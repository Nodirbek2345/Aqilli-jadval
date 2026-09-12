use uuid::Uuid;

pub type EduflowId = Uuid;

pub fn new_id() -> Uuid {
    Uuid::new_v4()
}
