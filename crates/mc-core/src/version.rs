use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct McVersion {
    pub id: String,
    pub label: String,
    pub pack_format: u32,
    pub minor_format: Option<u32>,
    pub group: String,
    pub uses_min_max_format: bool,
    pub notes: String,
}

pub fn catalog() -> Vec<McVersion> {
    vec![
        McVersion {
            id: "1.8".into(),
            label: "1.6.1 – 1.8.9".into(),
            pack_format: 1,
            minor_format: None,
            group: "Legacy".into(),
            uses_min_max_format: false,
            notes: "Klasyczny uklad PvP: textures/blocks, textures/items, atlas GUI".into(),
        },
        McVersion {
            id: "1.9".into(),
            label: "1.9 – 1.10.2".into(),
            pack_format: 2,
            minor_format: None,
            group: "Legacy".into(),
            uses_min_max_format: false,
            notes: "Nowy system walki i tarcz, nadal liczba mnoga folderow".into(),
        },
        McVersion {
            id: "1.11".into(),
            label: "1.11 – 1.12.2".into(),
            pack_format: 3,
            minor_format: None,
            group: "Legacy".into(),
            uses_min_max_format: false,
            notes: "Male litery w nazwach plikow, dodany totem".into(),
        },
        McVersion {
            id: "1.13".into(),
            label: "1.13 – 1.14.4".into(),
            pack_format: 4,
            minor_format: None,
            group: "Flattening".into(),
            uses_min_max_format: false,
            notes: "Wielka zmiana sciezek: block/ i item/ zamiast blocks/ i items/".into(),
        },
        McVersion {
            id: "1.15".into(),
            label: "1.15 – 1.16.1".into(),
            pack_format: 5,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Nowe mapowanie tekstur skrzyn i czesci mobow".into(),
        },
        McVersion {
            id: "1.16.2".into(),
            label: "1.16.2 – 1.16.5".into(),
            pack_format: 6,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Nether Update i korekty modeli".into(),
        },
        McVersion {
            id: "1.17".into(),
            label: "1.17 – 1.17.1".into(),
            pack_format: 7,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Obsluga core shaders (np. obrysy i efekty)".into(),
        },
        McVersion {
            id: "1.18".into(),
            label: "1.18 – 1.18.2".into(),
            pack_format: 8,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Zmiany tekstur interfejsu i ekwipunku".into(),
        },
        McVersion {
            id: "1.19".into(),
            label: "1.19 – 1.19.2".into(),
            pack_format: 9,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Wild Update, nowe tekstury sculk i warden".into(),
        },
        McVersion {
            id: "1.19.3".into(),
            label: "1.19.3".into(),
            pack_format: 12,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Atlasy tekstur i nowy system ladowania".into(),
        },
        McVersion {
            id: "1.19.4".into(),
            label: "1.19.4".into(),
            pack_format: 13,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Dwa oddzielne glinty (item i entity) oraz trimy zbroi".into(),
        },
        McVersion {
            id: "1.20".into(),
            label: "1.20 – 1.20.1".into(),
            pack_format: 15,
            minor_format: None,
            group: "Modern".into(),
            uses_min_max_format: false,
            notes: "Trails & Tales, korekty ikon i przyciskow".into(),
        },
        McVersion {
            id: "1.20.2".into(),
            label: "1.20.2".into(),
            pack_format: 18,
            minor_format: None,
            group: "Sprites".into(),
            uses_min_max_format: false,
            notes: "Rozbicie atlasu icons.png / widgets.png na osobne sprite'y GUI/HUD".into(),
        },
        McVersion {
            id: "1.20.3".into(),
            label: "1.20.3 – 1.20.4".into(),
            pack_format: 22,
            minor_format: None,
            group: "Sprites".into(),
            uses_min_max_format: false,
            notes: "Nowe sprite'y interfejsu oraz nietoperz".into(),
        },
        McVersion {
            id: "1.20.5".into(),
            label: "1.20.5 – 1.20.6".into(),
            pack_format: 32,
            minor_format: None,
            group: "Sprites".into(),
            uses_min_max_format: false,
            notes: "Komponenty przedmiotow i zmiany w map_decorations".into(),
        },
        McVersion {
            id: "1.21".into(),
            label: "1.21 – 1.21.1".into(),
            pack_format: 34,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Tricky Trials, nowe bloki miedziane i tufowe".into(),
        },
        McVersion {
            id: "1.21.2".into(),
            label: "1.21.2 – 1.21.3".into(),
            pack_format: 42,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Korekty warstw zbroi i shaderow".into(),
        },
        McVersion {
            id: "1.21.4".into(),
            label: "1.21.4".into(),
            pack_format: 46,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Nowe definicje modeli przedmiotow (items/*.json)".into(),
        },
        McVersion {
            id: "1.21.5".into(),
            label: "1.21.5".into(),
            pack_format: 55,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Zmiany tekstur mobow i roslinnosci".into(),
        },
        McVersion {
            id: "1.21.6".into(),
            label: "1.21.6".into(),
            pack_format: 63,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Kolejne poprawki GUI i renderowania".into(),
        },
        McVersion {
            id: "1.21.7".into(),
            label: "1.21.7 – 1.21.8".into(),
            pack_format: 64,
            minor_format: None,
            group: "1.21+".into(),
            uses_min_max_format: false,
            notes: "Stabilna seria 1.21.x".into(),
        },
        McVersion {
            id: "1.21.9".into(),
            label: "1.21.9 – 1.21.10".into(),
            pack_format: 69,
            minor_format: Some(0),
            group: "1.21.9+ (zakres)".into(),
            uses_min_max_format: true,
            notes: "Wprowadzenie min_format i max_format w pack.mcmeta".into(),
        },
        McVersion {
            id: "1.21.11".into(),
            label: "1.21.11".into(),
            pack_format: 75,
            minor_format: Some(0),
            group: "1.21.9+ (zakres)".into(),
            uses_min_max_format: true,
            notes: "Nowy zakres formatu z min_format/max_format".into(),
        },
        McVersion {
            id: "26.1".into(),
            label: "26.1 – 26.1.2".into(),
            pack_format: 84,
            minor_format: Some(0),
            group: "26.x".into(),
            uses_min_max_format: true,
            notes: "Najnowszy format paczek z tablicami [major, minor]".into(),
        },
    ]
}

pub fn find_by_id(id: &str) -> Option<McVersion> {
    catalog().into_iter().find(|v| v.id == id)
}

pub fn find_by_format(pack_format: u32) -> Option<McVersion> {
    let list = catalog();
    list.iter()
        .find(|v| v.pack_format == pack_format)
        .cloned()
        .or_else(|| list.into_iter().rev().find(|v| v.pack_format <= pack_format))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_legacy_and_latest() {
        let legacy = find_by_id("1.8").unwrap();
        assert_eq!(legacy.pack_format, 1);
        assert!(!legacy.uses_min_max_format);

        let latest = find_by_id("26.1").unwrap();
        assert_eq!(latest.pack_format, 84);
        assert!(latest.uses_min_max_format);
    }

    #[test]
    fn resolves_by_format_number() {
        assert_eq!(find_by_format(34).unwrap().id, "1.21");
        assert_eq!(find_by_format(75).unwrap().id, "1.21.11");
    }
}
