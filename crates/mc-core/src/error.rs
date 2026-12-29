use thiserror::Error;

#[derive(Debug, Error)]
pub enum PackForgeError {
    #[error("Blad I/O: {0}")]
    Io(#[from] std::io::Error),

    #[error("Blad archiwum ZIP: {0}")]
    Zip(#[from] zip::result::ZipError),

    #[error("Blad JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Blad obrazu: {0}")]
    Image(#[from] image::ImageError),

    #[error("Nie znaleziono paczki: {0}")]
    PackNotFound(String),

    #[error("Nieobslugiwany format zrodla: {0}")]
    UnsupportedSource(String),

    #[error("Brak pliku w paczce: {0}")]
    EntryNotFound(String),

    #[error("Nieprawidlowy argument: {0}")]
    InvalidInput(String),
}

pub type Result<T> = std::result::Result<T, PackForgeError>;
