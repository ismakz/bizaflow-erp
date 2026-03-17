export interface LocationHierarchy {
    [country: string]: {
        [province: string]: string[];
    };
}

export const LOCATIONS: LocationHierarchy = {
    "RDC": {
        "Nord-Kivu": ["Goma", "Beni (Ville)", "Butembo", "Beni (Territoire)", "Lubero", "Masisi", "Nyiragongo", "Rutshuru", "Walikale"],
        "Sud-Kivu": ["Bukavu", "Fizi", "Idjwi", "Kabare", "Kalehe", "Mwenga", "Shabunda", "Uvira"],
        "Kinshasa": ["Kinshasa"],
        "Bas-Uele": ["Buta", "Aketi", "Ango", "Bambesa", "Bondo", "Poko"],
        "Equateur": ["Mbandaka", "Basankusu", "Bikoro", "Bolomba", "Bomongo", "Ingende", "Lukolela"],
        "Haut-Katanga": ["Lubumbashi", "Likasi", "Kipushi", "Mitwaba", "Pweto", "Sakania"],
        "Haut-Lomami": ["Kamina", "Bukama", "Kabongo", "Malemba-ulu"],
        "Haut-Uele": ["Isiro", "Dungu", "Faradje", "Niangara", "Rungu", "Wamba", "Watsa"],
        "Ituri": ["Bunia", "Aru", "Djugu", "Irumu", "Mahagi", "Mambasa"],
        "Kasai": ["Luebo", "Dekese", "Ilebo", "Kamonia", "Mweka"],
        "Kasai-Central": ["Kananga", "Demba", "Dibaya", "Dimbelenge", "Kazumba", "Luiza"],
        "Kasai-Oriental": ["Mbuji-Mayi", "Kabeya-Kamwanga", "Katanda", "Lupatapata", "Miabi", "Tshilenge"],
        "Kongo-Central": ["Matadi", "Boma", "Kasangulu", "Lukula", "Madimba", "Mbanza-Ngungu", "Moanda", "Songololo", "Tshela"],
        "Kwango": ["Kenge", "Feshi", "Kahemba", "Kasongo-Lunda", "Popokabaka"],
        "Kwilu": ["Bandundu", "Kikwit", "Bulungu", "Gungu", "Idiofa", "Masi-Manimba"],
        "Lomami": ["Kabinda", "Mwene-Ditu", "Kamiji", "Lubao", "Luilu", "Ngandajika"],
        "Lualaba": ["Kolwezi", "Dilolo", "Kapanga", "Lubudi", "Mutshatsha", "Sandoa"],
        "Maniema": ["Kindu", "Kabambare", "Kailo", "Kasongo", "Kibombo", "Lubutu", "Pangi", "Punia"],
        "Mai-Ndombe": ["Inongo", "Bolobo", "Kutu", "Kwamouth", "Mushie", "Oshwe", "Yumbi"],
        "Mongala": ["Lisala", "Bumba", "Bongandanga"],
        "Nord-Ubangi": ["Gbadolite", "Bosobolo", "Businga", "Mobayi-Mbongo"],
        "Sankuru": ["Lusambo", "Kole", "Lodja", "Lomela", "Lubefu", "Katako-Kombe"],
        "Sud-Ubangi": ["Gemena", "Budjala", "Kungu", "Libenge"],
        "Tanganyika": ["Kalemie", "Kabalo", "Kongolo", "Manono", "Moba", "Nyunzu"],
        "Tshopo": ["Kisangani", "Bafwasende", "Banalia", "Basoko", "Isangi", "Opala", "Ubundu", "Yahuma"],
        "Tshuapa": ["Boende", "Befale", "Djolu", "Ikela", "Monkoto", "Yatela"]
    },
    "Congo-Brazzaville": {
        "Bouenza": ["Madingou", "Nkayi", "Loutété"],
        "Brazzaville": ["Brazzaville"],
        "Cuvette": ["Owando", "Oyo", "Boundji"],
        "Cuvette-Ouest": ["Ewo", "Etoumbi"],
        "Kouilou": ["Loango", "Hinda"],
        "Lékoumou": ["Sibiti"],
        "Likouala": ["Impfondo", "Enyellé"],
        "Niari": ["Dolisie", "Mossendjo"],
        "Plateaux": ["Djambala", "Gamboma"],
        "Pointe-Noire": ["Pointe-Noire"],
        "Pool": ["Kinkala", "Mindouli"],
        "Sangha": ["Ouesso", "Sembe"]
    },
    "Rwanda": { "Toute la nation": ["Kigali", "Gisenyi", "Butare", "Ruhengeri"] },
    "Burundi": { "Toute la nation": ["Bujumbura", "Gitega", "Ngozi"] },
    "Tanzanie": { "Toute la nation": ["Dodoma", "Dar es Salaam", "Arusha", "Mwanza"] },
    "Ouganda": { "Toute la nation": ["Kampala", "Entebbe", "Jinja"] },
    "Kenya": { "Toute la nation": ["Nairobi", "Mombasa", "Kisumu"] },
    "Nigeria": { "Toute la nation": ["Abuja", "Lagos", "Kano"] },
    "Afrique du Sud": { "Toute la nation": ["Pretoria", "Johannesburg", "Cape Town", "Durban"] },
    "Zambie": { "Toute la nation": ["Lusaka", "Ndola", "Kitwe"] },
    "Angola": { "Toute la nation": ["Luanda", "Huambo", "Lobito"] }
};

export const COUNTRIES = Object.keys(LOCATIONS);
