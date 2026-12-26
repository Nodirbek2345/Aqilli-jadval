use serde::Serialize;
use tauri::State;
use uuid::Uuid;
use crate::state::AppState;
use crate::error::AppError;
use crate::commands::timetable::{
    build_domain_from_snapshot, split_individual_teacher_names, LiveScheduleSnapshot,
};
use std::collections::{BTreeSet, HashMap, HashSet};

use eduflow_database::repositories::{
    timetable_repo::TimetableRepository,
    lesson_repo::LessonRepository,
    room_repo::RoomRepository,
    group_repo::GroupRepository,
    subject_repo::SubjectRepository,
    time_slot_repo::TimeSlotRepository,
};
use eduflow_domain::value_objects::day_of_week::DayOfWeek;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAuditResult {
    pub quality: f64,
    pub hard_conflicts: i32,
    pub soft_violations: i32,
    pub conflicts: Vec<String>,
    pub explanation: Option<String>,
    pub summary: Option<String>,
    pub key_issues: Vec<String>,
    pub positive_aspects: Vec<String>,
    pub recommendations: Vec<String>,
}

fn day_name_uz(day: DayOfWeek) -> &'static str {
    match day {
        DayOfWeek::Monday => "Dushanba",
        DayOfWeek::Tuesday => "Seshanba",
        DayOfWeek::Wednesday => "Chorshanba",
        DayOfWeek::Thursday => "Payshanba",
        DayOfWeek::Friday => "Juma",
        DayOfWeek::Saturday => "Shanba",
        DayOfWeek::Sunday => "Yakshanba",
    }
}

fn count_internal_gaps(slot_nums: &[i32]) -> usize {
    if slot_nums.len() < 2 {
        return 0;
    }
    let mut unique: Vec<i32> = slot_nums.to_vec();
    unique.sort_unstable();
    unique.dedup();
    if unique.len() < 2 {
        return 0;
    }
    let first = unique[0];
    let last = unique[unique.len() - 1];
    ((last - first + 1) as usize).saturating_sub(unique.len())
}

#[tauri::command]
pub async fn run_ai_audit(
    timetable_id: Option<String>,
    _api_key: Option<String>,
    snapshot: Option<LiveScheduleSnapshot>,
    state: State<'_, AppState>,
) -> Result<AiAuditResult, AppError> {
    let (
        entries,
        lessons,
        teachers,
        groups,
        subjects,
        time_slots,
        group_slot_times,
        allow_consecutive_subjects,
        closed_days,
        teacher_unavail,
        teacher_group_unavail,
        subject_unavail,
        group_unavail,
    ) = if let Some(snap) = snapshot {
        let dom = build_domain_from_snapshot(&snap);
        (
            dom.entries,
            dom.lessons,
            dom.teachers,
            dom.groups,
            dom.subjects,
            dom.time_slots,
            dom.group_slot_times,
            dom.allow_consecutive_subjects,
            dom.closed_days,
            dom.teacher_unavailable,
            dom.teacher_group_unavailable,
            dom.subject_unavailable,
            dom.group_unavailable,
        )
    } else {
        let raw_id = timetable_id
            .ok_or_else(|| AppError::Validation("Jadval ID yoki snapshot yuborilmadi".into()))?;
        let parsed_id = Uuid::parse_str(&raw_id)
            .map_err(|_| AppError::Validation("Noto'g'ri Jadval ID".into()))?;

        let repo = TimetableRepository::new(&state.pool);
        let timetable = repo
            .get_by_id(parsed_id)
            .await?
            .ok_or_else(|| AppError::not_found("Jadval topilmadi"))?;
        let entries = repo.list_entries(parsed_id).await?;

        let inst_id = timetable.institution_id;
        let lessons = LessonRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let _rooms = RoomRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let groups = GroupRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let subjects = SubjectRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let time_slots = TimeSlotRepository::new(&state.pool).list_by_institution(inst_id).await?;
        let teachers = eduflow_database::repositories::TeacherRepository::new(&state.pool)
            .list_by_institution(inst_id)
            .await?;
        (
            entries,
            lessons,
            teachers,
            groups,
            subjects,
            time_slots,
            HashMap::new(),
            HashSet::new(),
            vec![],
            HashMap::new(),
            HashMap::new(),
            HashMap::new(),
            HashMap::new(),
        )
    };

    let lesson_map: HashMap<Uuid, _> = lessons.iter().map(|l| (l.id, l)).collect();
    let group_name_map: HashMap<Uuid, &str> = groups.iter().map(|g| (g.id, g.name.as_str())).collect();
    let subject_name_map: HashMap<Uuid, &str> = subjects.iter().map(|s| (s.id, s.name.as_str())).collect();
    let teacher_raw_map: HashMap<Uuid, &str> = teachers.iter().map(|t| (t.id, t.full_name.as_str())).collect();
    let slot_num_map: HashMap<Uuid, i32> = time_slots.iter().map(|ts| (ts.id, ts.slot_number)).collect();
    let closed_day_set: HashSet<DayOfWeek> = closed_days.into_iter().collect();

    // Room rules intentionally excluded: Xonalar section was removed by user request.
    let mut hard_conflicts: i32 = 0;
    let mut soft_violations: i32 = 0;
    let mut teacher_overlap_count: i32 = 0;
    let mut group_overlap_count: i32 = 0;
    let mut blocked_violation_count: i32 = 0;
    let mut morning_gap_count: i32 = 0;
    let mut teacher_gap_count: i32 = 0;
    let mut same_day_dup_count: i32 = 0;

    let mut conflicts: Vec<String> = Vec::new();
    let mut key_issues: Vec<String> = Vec::new();
    let mut recommendations: Vec<String> = Vec::new();

    // Group entries by (day, slot_num) for group overlaps, and by (day, person) for real-time teacher overlaps.
    let mut by_day_slot: HashMap<(DayOfWeek, i32), Vec<(&eduflow_domain::entities::timetable::TimetableEntry, &eduflow_domain::entities::lesson::Lesson)>> = HashMap::new();
    let mut teacher_day_entries: HashMap<(String, DayOfWeek), (String, Vec<(&eduflow_domain::entities::timetable::TimetableEntry, &eduflow_domain::entities::lesson::Lesson, i32, Option<(i32, i32)>)>)> = HashMap::new();
    let mut group_day_slots: HashMap<(Uuid, DayOfWeek), Vec<i32>> = HashMap::new();
    let mut teacher_day_slots: HashMap<(String, DayOfWeek), (String, Vec<(i32, Option<(i32, i32)>)>)> = HashMap::new();
    let mut group_subject_day: HashMap<(Uuid, Uuid, DayOfWeek), usize> = HashMap::new();
    let mut seen_split_subj_slot: HashSet<(Uuid, Uuid, DayOfWeek, i32)> = HashSet::new();

    for entry in &entries {
        let Some(&lesson) = lesson_map.get(&entry.lesson_id) else { continue };
        let slot_num = slot_num_map.get(&entry.slot_id).copied().unwrap_or(0);
        let g_name = group_name_map.get(&lesson.group_id).copied().unwrap_or("Guruh");
        let s_name = subject_name_map.get(&lesson.subject_id).copied().unwrap_or("Fan");
        let d_name = day_name_uz(entry.day_of_week);

        // 1. Closed day check
        if closed_day_set.contains(&entry.day_of_week) {
            hard_conflicts += 1;
            blocked_violation_count += 1;
            let msg = format!("{d_name}, {}-para: {g_name} — \"{s_name}\" yopilgan hafta kuniga qo‘yilgan.", slot_num + 1);
            conflicts.push(msg.clone());
            key_issues.push(format!("Yopiq kun buzilishi: {msg}"));
        } else if group_unavail
            .get(&lesson.group_id)
            .map(|v| v.iter().any(|(d, sid)| *d == entry.day_of_week && *sid == entry.slot_id))
            .unwrap_or(false)
        {
            hard_conflicts += 1;
            blocked_violation_count += 1;
            let msg = format!("{d_name}, {}-para: {g_name} guruhi bu vaqtda yopilgan (\"{s_name}\").", slot_num + 1);
            conflicts.push(msg.clone());
            key_issues.push(format!("Yopiq guruh vaqti: {msg}"));
        }

        // 2. Blocked subject check
        if subject_unavail
            .get(&lesson.subject_id)
            .map(|v| v.iter().any(|(d, sid)| *d == entry.day_of_week && *sid == entry.slot_id))
            .unwrap_or(false)
        {
            hard_conflicts += 1;
            blocked_violation_count += 1;
            let msg = format!("{d_name}, {}-para: \"{s_name}\" fani bu kun/parada yopilgan ({g_name}).", slot_num + 1);
            conflicts.push(msg.clone());
            key_issues.push(format!("Yopiq fan vaqti: {msg}"));
        }

        // 3. Blocked teacher check (global or group-specific)
        for &tid in &lesson.teacher_ids {
            if teacher_unavail
                .get(&tid)
                .map(|v| v.iter().any(|(d, sid)| *d == entry.day_of_week && *sid == entry.slot_id))
                .unwrap_or(false)
            {
                let t_name = teacher_raw_map.get(&tid).copied().unwrap_or("O‘qituvchi");
                hard_conflicts += 1;
                blocked_violation_count += 1;
                let msg = format!("{d_name}, {}-para: {t_name} bu vaqtda yopilgan ({g_name} — \"{s_name}\").", slot_num + 1);
                conflicts.push(msg.clone());
                key_issues.push(format!("Yopiq o‘qituvchi vaqti: {msg}"));
            } else if teacher_group_unavail
                .get(&(tid, lesson.group_id))
                .map(|v| v.iter().any(|(d, sid)| *d == entry.day_of_week && *sid == entry.slot_id))
                .unwrap_or(false)
            {
                let t_name = teacher_raw_map.get(&tid).copied().unwrap_or("O‘qituvchi");
                hard_conflicts += 1;
                blocked_violation_count += 1;
                let msg = format!("{d_name}, {}-para: {t_name} {g_name} guruhi uchun yopilgan (\"{s_name}\").", slot_num + 1);
                conflicts.push(msg.clone());
                key_issues.push(format!("Yopiq o‘qituvchi (guruh bo‘yicha): {msg}"));
            }
        }

        by_day_slot.entry((entry.day_of_week, slot_num)).or_default().push((entry, lesson));
        group_day_slots.entry((lesson.group_id, entry.day_of_week)).or_default().push(slot_num);

        let entry_iv = eduflow_constraints::rules::time_utils::resolve_group_interval_minutes(
            lesson.group_id,
            slot_num,
            lesson.duration_slots,
            &group_slot_times,
        );
        // Track individual teacher names (handles "Yusupova S, Xalikova M" vs "Yusupova S")
        let mut seen_person_in_lesson: HashSet<String> = HashSet::new();
        for &tid in &lesson.teacher_ids {
            if let Some(&raw) = teacher_raw_map.get(&tid) {
                for (norm, display) in split_individual_teacher_names(raw) {
                    if seen_person_in_lesson.insert(norm.clone()) {
                        let entry_vec = teacher_day_slots
                            .entry((norm.clone(), entry.day_of_week))
                            .or_insert_with(|| (display.clone(), Vec::new()));
                        entry_vec.1.push((slot_num, entry_iv));
                        teacher_day_entries
                            .entry((norm, entry.day_of_week))
                            .or_insert_with(|| (display, Vec::new()))
                            .1
                            .push((entry, lesson, slot_num, entry_iv));
                    }
                }
            }
        }

        if !allow_consecutive_subjects.contains(&lesson.subject_id) {
            let is_split = matches!(
                lesson.teaching_mode,
                eduflow_domain::entities::lesson::TeachingMode::SplitTeaching
            );
            let count_it = if is_split {
                seen_split_subj_slot.insert((lesson.group_id, lesson.subject_id, entry.day_of_week, slot_num))
            } else {
                true
            };
            if count_it {
                *group_subject_day.entry((lesson.group_id, lesson.subject_id, entry.day_of_week)).or_insert(0) += 1;
            }
        }
    }

    // 4a. Check teacher overlaps by actual clock time interval (falling back to slot_num)
    for ((_norm, day), (display, list)) in &teacher_day_entries {
        if list.len() < 2 {
            continue;
        }
        let d_name = day_name_uz(*day);
        for i in 0..list.len() {
            for j in (i + 1)..list.len() {
                let a = list[i];
                let b = list[j];
                let same_split_lesson = a.1.id == b.1.id
                    && matches!(a.1.teaching_mode, eduflow_domain::entities::lesson::TeachingMode::SplitTeaching);
                if same_split_lesson {
                    continue;
                }
                let overlap = match (a.3, b.3) {
                    (Some(iv_a), Some(iv_b)) => eduflow_constraints::rules::time_utils::intervals_overlap(iv_a, iv_b),
                    _ => a.2 == b.2,
                };
                if !overlap {
                    continue;
                }
                teacher_overlap_count += 1;
                hard_conflicts += 1;
                let ga = group_name_map.get(&a.1.group_id).copied().unwrap_or("Guruh");
                let gb = group_name_map.get(&b.1.group_id).copied().unwrap_or("Guruh");
                let sa = subject_name_map.get(&a.1.subject_id).copied().unwrap_or("Fan");
                let sb = subject_name_map.get(&b.1.subject_id).copied().unwrap_or("Fan");
                let time_label = match (a.3, b.3) {
                    (Some(iv_a), Some(iv_b)) => format!(
                        "{:02}:{:02}–{:02}:{:02} / {:02}:{:02}–{:02}:{:02}",
                        iv_a.0 / 60, iv_a.0 % 60, iv_a.1 / 60, iv_a.1 % 60,
                        iv_b.0 / 60, iv_b.0 % 60, iv_b.1 / 60, iv_b.1 % 60
                    ),
                    _ => format!("{}-para", a.2 + 1),
                };
                let msg = format!(
                    "{d_name}, {time_label}: {display} bir vaqtda parallel qo‘yilgan ({ga} — {sa} va {gb} — {sb})."
                );
                conflicts.push(msg.clone());
                key_issues.push(format!("O‘qituvchi parallel to‘qnashuvi: {msg}"));
            }
        }
    }

    // 4b. Group overlaps strictly by (day, slot_num)
    for ((day, slot_num), bucket) in &by_day_slot {
        let d_name = day_name_uz(*day);
        if bucket.len() < 2 {
            continue;
        }
        let mut by_group: HashMap<Uuid, Vec<(&eduflow_domain::entities::timetable::TimetableEntry, &eduflow_domain::entities::lesson::Lesson)>> = HashMap::new();
        for &(e, l) in bucket {
            by_group.entry(l.group_id).or_default().push((e, l));
        }

        // Group overlaps (allow SplitTeaching of the exact same subject)
        for (gid, list) in by_group {
            if list.len() < 2 {
                continue;
            }
            let mut has_collision = false;
            for i in 0..list.len() {
                for j in (i + 1)..list.len() {
                    let a = list[i].1;
                    let b = list[j].1;
                    let both_split_same_subject = matches!(
                        (&a.teaching_mode, &b.teaching_mode),
                        (
                            eduflow_domain::entities::lesson::TeachingMode::SplitTeaching,
                            eduflow_domain::entities::lesson::TeachingMode::SplitTeaching
                        )
                    ) && a.subject_id == b.subject_id;
                    if !both_split_same_subject {
                        has_collision = true;
                        break;
                    }
                }
                if has_collision {
                    break;
                }
            }
            if has_collision {
                group_overlap_count += 1;
                hard_conflicts += 1;
                let g_name = group_name_map.get(&gid).copied().unwrap_or("Guruh");
                let subjects_str: BTreeSet<&str> = list
                    .iter()
                    .map(|(_, l)| subject_name_map.get(&l.subject_id).copied().unwrap_or("Fan"))
                    .collect();
                let msg = format!(
                    "{d_name}, {}-para: {g_name} guruhiga bir vaqtda bir nechta dars parallel qo‘yilgan ({}).",
                    slot_num + 1,
                    subjects_str.into_iter().collect::<Vec<_>>().join(", ")
                );
                conflicts.push(msg.clone());
                key_issues.push(format!("Guruh parallel to‘qnashuvi: {msg}"));
            }
        }
    }

    // 5. Morning & internal gap check for groups (catches empty 1-para / 2-para / 3-para!)
    for (&(gid, day), slots) in &group_day_slots {
        if slots.is_empty() {
            continue;
        }
        let mut unique: Vec<i32> = slots.clone();
        unique.sort_unstable();
        unique.dedup();
        let max_slot = *unique.last().unwrap();
        let missing: Vec<String> = (0..max_slot)
            .filter(|s| !unique.contains(s))
            .map(|s| format!("{}-para", s + 1))
            .collect();
        if !missing.is_empty() {
            morning_gap_count += missing.len() as i32;
            soft_violations += missing.len() as i32;
            let g_name = group_name_map.get(&gid).copied().unwrap_or("Guruh");
            let d_name = day_name_uz(day);
            key_issues.push(format!(
                "Bo‘sh para ({g_name}, {d_name}): {} bo‘sh qolgan, lekin {}-parada dars bor. Tavsiya: {}-parani {}ga ko‘chiring.",
                missing.join(", "),
                max_slot + 1,
                max_slot + 1,
                missing[0]
            ));
        }
    }

    // 6. Teacher internal gap (oyna) check in pure Uzbek (uses actual clock intervals when configured)
    for ((_norm, day), (display, items)) in &teacher_day_slots {
        let gaps = if items.iter().all(|(_, iv)| iv.is_some()) {
            let mut ivs: Vec<(i32, i32)> = items.iter().filter_map(|(_, iv)| *iv).collect();
            eduflow_constraints::rules::time_utils::count_time_gaps(
                &mut ivs,
                eduflow_constraints::rules::time_utils::MAX_BREAK_MINUTES_BEFORE_GAP,
            )
        } else {
            let slots: Vec<i32> = items.iter().map(|(s, _)| *s).collect();
            count_internal_gaps(&slots)
        };
        if gaps > 0 {
            teacher_gap_count += gaps as i32;
            soft_violations += gaps as i32;
            let d_name = day_name_uz(*day);
            if key_issues.len() < 40 {
                key_issues.push(format!(
                    "O‘qituvchi oynasi: {display} — {d_name} kuni {gaps} para bo‘shliq (fortochka) bor."
                ));
            }
        }
    }

    // 7. Same-day duplicate subject check in pure Uzbek
    for (&(gid, sid, day), &count) in &group_subject_day {
        if count > 1 {
            let extra = (count - 1) as i32;
            same_day_dup_count += extra;
            soft_violations += extra;
            let g_name = group_name_map.get(&gid).copied().unwrap_or("Guruh");
            let s_name = subject_name_map.get(&sid).copied().unwrap_or("Fan");
            let d_name = day_name_uz(day);
            if key_issues.len() < 40 {
                key_issues.push(format!(
                    "Takroriy fan: {g_name} — \"{s_name}\" {d_name} kuni {count} marta qo‘yilgan."
                ));
            }
        }
    }

    // Actionable Uzbek recommendations
    if teacher_overlap_count > 0 {
        recommendations.push(format!(
            "{teacher_overlap_count} ta o‘qituvchi parallel to‘qnashuvi aniqlandi. Ulardan birini boshqa kunga yoki bo‘sh 1–3-paraga ko‘chiring (yoki \"Avtomatik tuzatish\" tugmasini bosing)."
        ));
    }
    if group_overlap_count > 0 {
        recommendations.push(format!(
            "{group_overlap_count} ta guruh parallel to‘qnashuvi bor. Guruhni ikkiga bo‘lib o‘tilmaydigan darslarni alohida paralarga ajrating."
        ));
    }
    if blocked_violation_count > 0 {
        recommendations.push(format!(
            "{blocked_violation_count} ta dars yopilgan kun yoki parada turibdi. Muharrirda ochiq kun/paraga ko‘chiring."
        ));
    }
    if morning_gap_count > 0 {
        recommendations.push(format!(
            "Guruhlarda jami {morning_gap_count} ta bo‘sh 1–3-para aniqlandi (masalan, 1-para bo‘sh, lekin 2–4-parada dars bor). Darslarni ketma-ket 1-, 2-, 3-paralarga suring; \"AI orqali Yaratish\" ni qayta ishlatish buni avtomatik zichlashtiradi."
        ));
    }
    if teacher_gap_count > 0 {
        recommendations.push(format!(
            "O‘qituvchilarda jami {teacher_gap_count} para bo‘sh oyna (fortochka) bor. Imkon qadar o‘qituvchi darslarini ketma-ket paralarga joylang."
        ));
    }
    if same_day_dup_count > 0 {
        recommendations.push(format!(
            "{same_day_dup_count} ta fan bir kunda takrorlangan. Iloji bo‘lsa, boshqa kunga yoying yoki \"Qoidalar → Fan bog‘liqliklari\" da ketma-ket ruxsat bering."
        ));
    }
    if hard_conflicts == 0 && morning_gap_count == 0 && teacher_gap_count == 0 {
        recommendations.push("Jadval parallel to‘qnashuvlarsiz va 1–3-paralar zich to‘ldirilgan. Zarurat bo‘lsa, qo‘shimcha darslarni Muharrirda 4-paraga qo‘lda qo‘shishingiz mumkin.".to_string());
    }

    // Honest deterministic Uzbek quality score
    let quality = if hard_conflicts == 0 {
        (100.0 * (-(soft_violations as f64) / 30.0).exp()).clamp(0.0, 100.0)
    } else {
        let hard_factor = (1.0 - (hard_conflicts as f64) * 0.15).max(0.0);
        (75.0 * hard_factor * (-(soft_violations as f64) / 40.0).exp()).clamp(0.0, 75.0)
    };

    let mut positive_aspects = Vec::new();
    if teacher_overlap_count == 0 && group_overlap_count == 0 {
        positive_aspects.push("O‘qituvchi (qo‘shma ismlar kesimida ham) va guruhlar bo‘yicha 0 ta parallel to‘qnashuv aniqlandi!".to_string());
    }
    if blocked_violation_count == 0 {
        positive_aspects.push("Yopilgan kun, guruh, o‘qituvchi va fan cheklovlarining barchasi bajarilgan.".to_string());
    }
    if morning_gap_count == 0 {
        positive_aspects.push("1–3-paralarda birorta ham bo‘sh qolgan dars o‘rni (erta bo‘shliq) yo‘q!".to_string());
    }
    if quality >= 90.0 {
        positive_aspects.push("Jadval juda yuqori sifatga ega (90% dan yuqori).".to_string());
    }

    let summary = if hard_conflicts == 0 {
        format!(
            "Jadval sifati: {:.1}%. Parallel to‘qnashuvlar: 0 ta (o‘qituvchi: 0, guruh: 0). Yopiq vaqt buzilishi: 0 ta. Bo‘sh 1–3-para: {} ta. O‘qituvchi oynasi: {} ta. Takroriy fan: {} ta.",
            quality, morning_gap_count, teacher_gap_count, same_day_dup_count
        )
    } else {
        format!(
            "DIQQAT! Jadval sifati: {:.1}%. Jiddiy xatolar: {} ta (o‘qituvchi parallel: {}, guruh parallel: {}, yopiq vaqt buzilishi: {}). Bo‘sh 1–3-para: {} ta. Darhol tuzatish tavsiya etiladi.",
            quality, hard_conflicts, teacher_overlap_count, group_overlap_count, blocked_violation_count, morning_gap_count
        )
    };

    Ok(AiAuditResult {
        quality,
        hard_conflicts,
        soft_violations,
        conflicts,
        explanation: Some(summary.clone()),
        summary: Some(summary),
        key_issues,
        positive_aspects,
        recommendations,
    })
}
