import type { Group, Header } from '../lib/scheduleDoc';

export function ScheduleSheet({
  group,
  header,
}: {
  group: Group;
  header: Header;
}) {
  return (
    <section className="schedule-sheet">
      <div className="approve">
        “Tasdiqlayman”{'\n'}
        {header.directorLine}
        {'\n'}
        {header.dateLine}
      </div>
      <table>
        <colgroup>
          {[8, 10, 43, 29, 10].map((w, i) => (
            <col key={i} style={{ width: `${w}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th colSpan={5} className="title-cell">
              {group.title}
            </th>
          </tr>
          <tr>
            <th className="head-v">
              <span className="v">Hafta kunlari</span>
            </th>
            <th className="head-v">
              <span className="v">Tartib raqami</span>
            </th>
            <th className="head-h">Fanning nomi</th>
            <th className="head-h">O‘qituvchining ismi va familiyasi</th>
            <th className="head-v">
              <span className="v">Xona №</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {group.days.flatMap((day) => {
            const rows = day.pairs.flatMap((p) =>
              (p.entries.length ? p.entries : [{ subject: '', teacher: '', room: '' }]).map(
                (e, i, all) => ({ p, e, i, all })
              )
            );
            return rows.map(({ p, e, i, all }, r) => (
              <tr key={`${day.name}-${p.number}-${i}`}>
                {r === 0 && (
                  <td rowSpan={rows.length} className="day-cell">
                    <span className="v">{day.name}</span>
                  </td>
                )}
                {i === 0 && (
                  <td rowSpan={all.length}>
                    <div>{p.number}</div>
                    {p.time && <div style={{ fontSize: '8.5pt', lineHeight: 1.1 }}>{p.time}</div>}
                  </td>
                )}
                {(['subject', 'teacher', 'room'] as const).map((k) => {
                  const same = all.every((x) => x[k] === all[0][k]);
                  if (same && i > 0) return null;
                  return (
                    <td key={k} rowSpan={same ? all.length : 1}>
                      {e[k]}
                    </td>
                  );
                })}
              </tr>
            ));
          })}
        </tbody>
      </table>
      <footer>
        <span>{header.methodistTitle}</span>
        <span>{header.methodistName}</span>
      </footer>
    </section>
  );
}
