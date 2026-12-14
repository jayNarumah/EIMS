/** ISO-style state codes used across school enrolment and campus forms. */
export const NIGERIA_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: 'NG-AB', name: 'Abia' },
  { code: 'NG-AD', name: 'Adamawa' },
  { code: 'NG-AK', name: 'Akwa Ibom' },
  { code: 'NG-AN', name: 'Anambra' },
  { code: 'NG-BA', name: 'Bauchi' },
  { code: 'NG-BY', name: 'Bayelsa' },
  { code: 'NG-BE', name: 'Benue' },
  { code: 'NG-BO', name: 'Borno' },
  { code: 'NG-CR', name: 'Cross River' },
  { code: 'NG-DE', name: 'Delta' },
  { code: 'NG-EB', name: 'Ebonyi' },
  { code: 'NG-ED', name: 'Edo' },
  { code: 'NG-EK', name: 'Ekiti' },
  { code: 'NG-EN', name: 'Enugu' },
  { code: 'NG-FC', name: 'Federal Capital Territory' },
  { code: 'NG-GO', name: 'Gombe' },
  { code: 'NG-IM', name: 'Imo' },
  { code: 'NG-JI', name: 'Jigawa' },
  { code: 'NG-KD', name: 'Kaduna' },
  { code: 'NG-KN', name: 'Kano' },
  { code: 'NG-KT', name: 'Katsina' },
  { code: 'NG-KE', name: 'Kebbi' },
  { code: 'NG-KO', name: 'Kogi' },
  { code: 'NG-KW', name: 'Kwara' },
  { code: 'NG-LA', name: 'Lagos' },
  { code: 'NG-NA', name: 'Nasarawa' },
  { code: 'NG-NI', name: 'Niger' },
  { code: 'NG-OG', name: 'Ogun' },
  { code: 'NG-ON', name: 'Ondo' },
  { code: 'NG-OS', name: 'Osun' },
  { code: 'NG-OY', name: 'Oyo' },
  { code: 'NG-PL', name: 'Plateau' },
  { code: 'NG-RI', name: 'Rivers' },
  { code: 'NG-SO', name: 'Sokoto' },
  { code: 'NG-TA', name: 'Taraba' },
  { code: 'NG-YO', name: 'Yobe' },
  { code: 'NG-ZA', name: 'Zamfara' },
];

/** Local government areas keyed by state code. Values are display names stored on records. */
export const NIGERIA_LGAS: Readonly<Record<string, readonly string[]>> = {
  'NG-AB': [
    'Aba North', 'Aba South', 'Arochukwu', 'Bende', 'Ikwuano', 'Isiala Ngwa North', 'Isiala Ngwa South',
    'Isuikwuato', 'Obi Ngwa', 'Ohafia', 'Osisioma', 'Ugwunagbo', 'Ukwa East', 'Ukwa West', 'Umuahia North',
    'Umuahia South', 'Umu Nneochi',
  ],
  'NG-AD': [
    'Demsa', 'Fufore', 'Ganye', 'Gayuk', 'Gombi', 'Grie', 'Hong', 'Jada', 'Lamurde', 'Madagali', 'Maiha',
    'Mayo Belwa', 'Michika', 'Mubi North', 'Mubi South', 'Numan', 'Shelleng', 'Song', 'Toungo', 'Yola North',
    'Yola South',
  ],
  'NG-AK': [
    'Abak', 'Eastern Obolo', 'Eket', 'Esit Eket', 'Essien Udim', 'Etim Ekpo', 'Etinan', 'Ibeno', 'Ibesikpo Asutan',
    'Ibiono Ibom', 'Ika', 'Ikono', 'Ikot Abasi', 'Ikot Ekpene', 'Ini', 'Itu', 'Mbo', 'Mkpat Enin', 'Nsit Atai',
    'Nsit Ibom', 'Nsit Ubium', 'Obot Akara', 'Okobo', 'Onna', 'Oron', 'Oruk Anam', 'Udung Uko', 'Ukanafun',
    'Uruan', 'Urue Offong/Oruko', 'Uyo',
  ],
  'NG-AN': [
    'Aguata', 'Anambra East', 'Anambra West', 'Anaocha', 'Awka North', 'Awka South', 'Ayamelum', 'Dunukofia',
    'Ekwusigo', 'Idemili North', 'Idemili South', 'Ihiala', 'Njikoka', 'Nnewi North', 'Nnewi South', 'Ogbaru',
    'Onitsha North', 'Onitsha South', 'Orumba North', 'Orumba South', 'Oyi',
  ],
  'NG-BA': [
    'Alkaleri', 'Bauchi', 'Bogoro', 'Damban', 'Darazo', 'Dass', 'Gamawa', 'Ganjuwa', 'Giade', 'Itas/Gadau',
    "Jama'are", 'Katagum', 'Kirfi', 'Misau', 'Ningi', 'Shira', 'Tafawa Balewa', 'Toro', 'Warji', 'Zaki',
  ],
  'NG-BY': [
    'Brass', 'Ekeremor', 'Kolokuma/Opokuma', 'Nembe', 'Ogbia', 'Sagbama', 'Southern Ijaw', 'Yenagoa',
  ],
  'NG-BE': [
    'Ado', 'Agatu', 'Apa', 'Buruku', 'Gboko', 'Guma', 'Gwer East', 'Gwer West', 'Katsina-Ala', 'Konshisha',
    'Kwande', 'Logo', 'Makurdi', 'Obi', 'Ogbadibo', 'Ohimini', 'Oju', 'Okpokwu', 'Oturkpo', 'Tarka', 'Ukum',
    'Ushongo', 'Vandeikya',
  ],
  'NG-BO': [
    'Abadam', 'Askira/Uba', 'Bama', 'Bayo', 'Biu', 'Chibok', 'Damboa', 'Dikwa', 'Gubio', 'Guzamala', 'Gwoza',
    'Hawul', 'Jere', 'Kaga', 'Kala/Balge', 'Konduga', 'Kukawa', 'Kwaya Kusar', 'Mafa', 'Magumeri',
    'Maiduguri', 'Marte', 'Mobbar', 'Monguno', 'Ngala', 'Nganzai', 'Shani',
  ],
  'NG-CR': [
    'Abi', 'Akamkpa', 'Akpabuyo', 'Bakassi', 'Bekwarra', 'Biase', 'Boki', 'Calabar Municipal', 'Calabar South',
    'Etung', 'Ikom', 'Obanliku', 'Obubra', 'Obudu', 'Odukpani', 'Ogoja', 'Yakuur', 'Yala',
  ],
  'NG-DE': [
    'Aniocha North', 'Aniocha South', 'Bomadi', 'Burutu', 'Ethiope East', 'Ethiope West', 'Ika North East',
    'Ika South', 'Isoko North', 'Isoko South', 'Ndokwa East', 'Ndokwa West', 'Okpe', 'Oshimili North',
    'Oshimili South', 'Patani', 'Sapele', 'Udu', 'Ughelli North', 'Ughelli South', 'Ukwuani', 'Uvwie',
    'Warri North', 'Warri South', 'Warri South West',
  ],
  'NG-EB': [
    'Abakaliki', 'Afikpo North', 'Afikpo South', 'Ebonyi', 'Ezza North', 'Ezza South', 'Ikwo', 'Ishielu',
    'Ivo', 'Izzi', 'Ohaozara', 'Ohaukwu', 'Onicha',
  ],
  'NG-ED': [
    'Akoko-Edo', 'Egor', 'Esan Central', 'Esan North-East', 'Esan South-East', 'Esan West', 'Etsako Central',
    'Etsako East', 'Etsako West', 'Igueben', 'Ikpoba Okha', 'Oredo', 'Orhionmwon', 'Ovia North-East',
    'Ovia South-West', 'Owan East', 'Owan West', 'Uhunmwonde',
  ],
  'NG-EK': [
    'Ado Ekiti', 'Efon', 'Ekiti East', 'Ekiti South-West', 'Ekiti West', 'Emure', 'Gbonyin', 'Ido Osi', 'Ijero',
    'Ikere', 'Ikole', 'Ilejemeje', 'Irepodun/Ifelodun', 'Ise/Orun', 'Moba', 'Oye',
  ],
  'NG-EN': [
    'Aninri', 'Awgu', 'Enugu East', 'Enugu North', 'Enugu South', 'Ezeagu', 'Igbo Etiti', 'Igbo Eze North',
    'Igbo Eze South', 'Isi Uzo', 'Nkanu East', 'Nkanu West', 'Nsukka', 'Oji River', 'Udenu', 'Udi', 'Uzo Uwani',
  ],
  'NG-FC': [
    'Abaji', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali', 'Municipal Area Council',
  ],
  'NG-GO': [
    'Akko', 'Balanga', 'Billiri', 'Dukku', 'Funakaye', 'Gombe', 'Kaltungo', 'Kwami', 'Nafada', 'Shongom',
    'Yamaltu/Deba',
  ],
  'NG-IM': [
    'Aboh Mbaise', 'Ahiazu Mbaise', 'Ehime Mbano', 'Ezinihitte', 'Ideato North', 'Ideato South', 'Ihitte/Uboma',
    'Ikeduru', 'Isiala Mbano', 'Isu', 'Mbaitoli', 'Ngor Okpala', 'Njaba', 'Nkwerre', 'Nwangele', 'Obowo',
    'Oguta', 'Ohaji/Egbema', 'Okigwe', 'Orlu', 'Orsu', 'Oru East', 'Oru West', 'Owerri Municipal',
    'Owerri North', 'Owerri West', 'Unuimo',
  ],
  'NG-JI': [
    'Auyo', 'Babura', 'Biriniwa', 'Birnin Kudu', 'Buji', 'Dutse', 'Gagarawa', 'Garki', 'Gumel', 'Guri', 'Gwaram',
    'Gwiwa', 'Hadejia', 'Jahun', 'Kafin Hausa', 'Kazaure', 'Kiri Kasama', 'Kiyawa', 'Kaugama', 'Maigatari',
    'Malam Madori', 'Miga', 'Ringim', 'Roni', 'Sule Tankarkar', 'Taura', 'Yankwashi',
  ],
  'NG-KD': [
    'Birnin Gwari', 'Chikun', 'Giwa', 'Igabi', 'Ikara', 'Jaba', "Jema'a", 'Kachia', 'Kaduna North', 'Kaduna South',
    'Kagarko', 'Kajuru', 'Kaura', 'Kauru', 'Kubau', 'Kudan', 'Lere', 'Makarfi', 'Sabon Gari', 'Sanga', 'Soba',
    'Zangon Kataf', 'Zaria',
  ],
  'NG-KN': [
    'Ajingi', 'Albasu', 'Bagwai', 'Bebeji', 'Bichi', 'Bunkure', 'Dala', 'Dambatta', 'Dawakin Kudu', 'Dawakin Tofa',
    'Doguwa', 'Fagge', 'Gabasawa', 'Garko', 'Garun Mallam', 'Gaya', 'Gezawa', 'Gwale', 'Gwarzo', 'Kabo',
    'Kano Municipal', 'Karaye', 'Kibiya', 'Kiru', 'Kumbotso', 'Kunchi', 'Kura', 'Madobi', 'Makoda', 'Minjibir',
    'Nasarawa', 'Rano', 'Rimin Gado', 'Rogo', 'Shanono', 'Sumaila', 'Takai', 'Tarauni', 'Tofa', 'Tsanyawa',
    'Tudun Wada', 'Ungogo', 'Warawa', 'Wudil',
  ],
  'NG-KT': [
    'Bakori', 'Batagarawa', 'Batsari', 'Baure', 'Bindawa', 'Charanchi', 'Dandume', 'Danja', 'Dan Musa', 'Daura',
    'Dutsi', 'Dutsin Ma', 'Faskari', 'Funtua', 'Ingawa', 'Jibia', 'Kafur', 'Kaita', 'Kankara', 'Kankia', 'Katsina',
    'Kurfi', 'Kusada', "Mai'Adua", 'Malumfashi', 'Mani', 'Mashi', 'Matazu', 'Musawa', 'Rimi', 'Sabuwa', 'Safana',
    'Sandamu', 'Zango',
  ],
  'NG-KE': [
    'Aleiro', 'Arewa Dandi', 'Argungu', 'Augie', 'Bagudo', 'Birnin Kebbi', 'Bunza', 'Dandi', 'Fakai', 'Gwandu',
    'Jega', 'Kalgo', 'Koko/Besse', 'Maiyama', 'Ngaski', 'Sakaba', 'Shanga', 'Suru', 'Wasagu/Danko', 'Yauri',
    'Zuru',
  ],
  'NG-KO': [
    'Adavi', 'Ajaokuta', 'Ankpa', 'Bassa', 'Dekina', 'Ibaji', 'Idah', 'Igalamela Odolu', 'Ijumu', 'Kabba/Bunu',
    'Kogi', 'Lokoja', 'Mopa Muro', 'Ofu', 'Ogori/Magongo', 'Okehi', 'Okene', 'Olamaboro', 'Omala', 'Yagba East',
    'Yagba West',
  ],
  'NG-KW': [
    'Asa', 'Baruten', 'Edu', 'Ekiti', 'Ifelodun', 'Ilorin East', 'Ilorin South', 'Ilorin West', 'Irepodun', 'Isin',
    'Kaiama', 'Moro', 'Offa', 'Oke Ero', 'Oyun', 'Pategi',
  ],
  'NG-LA': [
    'Agege', 'Ajeromi-Ifelodun', 'Alimosho', 'Amuwo-Odofin', 'Apapa', 'Badagry', 'Epe', 'Eti Osa', 'Ibeju-Lekki',
    'Ifako-Ijaiye', 'Ikeja', 'Ikorodu', 'Kosofe', 'Lagos Island', 'Lagos Mainland', 'Mushin', 'Ojo', 'Oshodi-Isolo',
    'Shomolu', 'Surulere',
  ],
  'NG-NA': [
    'Akwanga', 'Awe', 'Doma', 'Karu', 'Keana', 'Keffi', 'Kokona', 'Lafia', 'Nasarawa', 'Nasarawa Egon', 'Obi',
    'Toto', 'Wamba',
  ],
  'NG-NI': [
    'Agaie', 'Agwara', 'Bida', 'Borgu', 'Bosso', 'Chanchaga', 'Edati', 'Gbako', 'Gurara', 'Katcha', 'Kontagora',
    'Lapai', 'Lavun', 'Magama', 'Mariga', 'Mashegu', 'Mokwa', 'Moya', 'Paikoro', 'Rafi', 'Rijau', 'Shiroro',
    'Suleja', 'Tafa', 'Wushishi',
  ],
  'NG-OG': [
    'Abeokuta North', 'Abeokuta South', 'Ado-Odo/Ota', 'Egbado North', 'Egbado South', 'Ewekoro', 'Ifo',
    'Ijebu East', 'Ijebu North', 'Ijebu North East', 'Ijebu Ode', 'Ikenne', 'Imeko Afon', 'Ipokia', 'Obafemi Owode',
    'Odeda', 'Odogbolu', 'Ogun Waterside', 'Remo North', 'Shagamu',
  ],
  'NG-ON': [
    'Akoko North-East', 'Akoko North-West', 'Akoko South-East', 'Akoko South-West', 'Akure North', 'Akure South',
    'Ese Odo', 'Idanre', 'Ifedore', 'Ilaje', 'Ile Oluji/Okeigbo', 'Irele', 'Odigbo', 'Okitipupa', 'Ondo East',
    'Ondo West', 'Ose', 'Owo',
  ],
  'NG-OS': [
    'Atakunmosa East', 'Atakunmosa West', 'Aiyedaade', 'Aiyedire', 'Boluwaduro', 'Boripe', 'Ede North', 'Ede South',
    'Ife Central', 'Ife East', 'Ife North', 'Ife South', 'Egbedore', 'Ejigbo', 'Ifedayo', 'Ifelodun', 'Ila',
    'Ilesa East', 'Ilesa West', 'Irepodun', 'Irewole', 'Isokan', 'Iwo', 'Obokun', 'Odo Otin', 'Ola Oluwa',
    'Olorunda', 'Oriade', 'Orolu', 'Osogbo',
  ],
  'NG-OY': [
    'Afijio', 'Akinyele', 'Atiba', 'Atisbo', 'Egbeda', 'Ibadan North', 'Ibadan North-East', 'Ibadan North-West',
    'Ibadan South-East', 'Ibadan South-West', 'Ibarapa Central', 'Ibarapa East', 'Ibarapa North', 'Ido',
    'Irepo', 'Iseyin', 'Itesiwaju', 'Iwajowa', 'Kajola', 'Lagelu', 'Ogbomosho North', 'Ogbomosho South',
    'Ogo Oluwa', 'Olorunsogo', 'Oluyole', 'Ona Ara', 'Orelope', 'Ori Ire', 'Oyo', 'Oyo East', 'Saki East',
    'Saki West', 'Surulere',
  ],
  'NG-PL': [
    'Barkin Ladi', 'Bassa', 'Bokkos', 'Jos East', 'Jos North', 'Jos South', 'Kanam', 'Kanke', 'Langtang North',
    'Langtang South', 'Mangu', 'Mikang', 'Pankshin', "Qua'an Pan", 'Riyom', 'Shendam', 'Wase',
  ],
  'NG-RI': [
    'Abua/Odual', 'Ahoada East', 'Ahoada West', 'Akuku-Toru', 'Andoni', 'Asari-Toru', 'Bonny', 'Degema',
    'Eleme', 'Emuoha', 'Etche', 'Gokana', 'Ikwerre', 'Khana', 'Obio/Akpor', 'Ogba/Egbema/Ndoni', 'Ogu/Bolo',
    'Okrika', 'Omuma', 'Opobo/Nkoro', 'Oyigbo', 'Port Harcourt', 'Tai',
  ],
  'NG-SO': [
    'Binji', 'Bodinga', 'Dange Shuni', 'Gada', 'Goronyo', 'Gudu', 'Gwadabawa', 'Illela', 'Isa', 'Kebbe', 'Kware',
    'Rabah', 'Sabon Birni', 'Shagari', 'Silame', 'Sokoto North', 'Sokoto South', 'Tambuwal', 'Tangaza', 'Tureta',
    'Wamako', 'Wurno', 'Yabo',
  ],
  'NG-TA': [
    'Ardo Kola', 'Bali', 'Donga', 'Gashaka', 'Gassol', 'Ibi', 'Jalingo', 'Karim Lamido', 'Kumi', 'Lau', 'Sardauna',
    'Takum', 'Ussa', 'Wukari', 'Yorro', 'Zing',
  ],
  'NG-YO': [
    'Bade', 'Bursari', 'Damaturu', 'Fika', 'Fune', 'Geidam', 'Gujba', 'Gulani', 'Jakusko', 'Karasuwa', 'Machina',
    'Nangere', 'Nguru', 'Potiskum', 'Tarmuwa', 'Yunusari', 'Yusufari',
  ],
  'NG-ZA': [
    'Anka', 'Bakura', 'Birnin Magaji/Kiyaw', 'Bukkuyum', 'Bungudu', 'Gummi', 'Gusau', 'Kaura Namoda', 'Maradun',
    'Maru', 'Shinkafi', 'Talata Mafara', 'Chafe', 'Zurmi',
  ],
};

export function nigeriaStateName(code?: string | null): string {
  if (!code) {
    return '—';
  }
  return NIGERIA_STATES.find((state) => state.code === code)?.name ?? code;
}

export function nigeriaLgasForState(stateCode?: string | null): readonly string[] {
  if (!stateCode) {
    return [];
  }
  return NIGERIA_LGAS[stateCode] ?? [];
}

/** Keep a stored LGA visible in the dropdown even if it is outside the current catalogue. */
export function nigeriaLgaOptions(stateCode?: string | null, current?: string | null): string[] {
  const base = [...nigeriaLgasForState(stateCode)];
  const value = current?.trim();
  if (value && !base.includes(value)) {
    base.unshift(value);
  }
  return base;
}

/** Seeded / canonical LGA jurisdiction suffixes (INV-17 reference codes). */
const LGA_JURISDICTION_OVERRIDES: Readonly<Record<string, string>> = {
  'NG-ZA:Gusau': 'NG-ZA-GUS',
  'NG-ZA:Kaura Namoda': 'NG-ZA-KNM',
  'NG-ZA:Talata Mafara': 'NG-ZA-TMF',
  'NG-KD:Kaduna Metropolitan': 'NG-KD-MET',
  'NG-KD:Kaduna North': 'NG-KD-KDN',
  'NG-KD:Kaduna South': 'NG-KD-KDS',
};

function lgaSuffixFromName(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) {
    return 'LGA';
  }
  if (words.length === 1) {
    return words[0].slice(0, 3).toUpperCase().padEnd(3, 'X');
  }
  const initials = words.map((word) => word[0]!.toUpperCase()).join('');
  if (initials.length >= 3) {
    return initials.slice(0, 3);
  }
  return (initials + words[0]!.slice(1)).slice(0, 3).toUpperCase();
}

/** Build `NG-ZA-GUS`-style jurisdiction code for an LGA under a state. */
export function nigeriaLgaJurisdictionCode(stateCode: string, lgaName: string): string {
  const state = stateCode.trim().toUpperCase();
  const name = lgaName.trim();
  const override = LGA_JURISDICTION_OVERRIDES[`${state}:${name}`];
  if (override) {
    return override;
  }
  return `${state}-${lgaSuffixFromName(name)}`;
}

export function nigeriaStateCodeFromJurisdiction(code?: string | null): string | null {
  if (!code) {
    return null;
  }
  const normalized = code.trim().toUpperCase();
  if (normalized === 'NG') {
    return null;
  }
  const match = normalized.match(/^(NG-[A-Z]{2})(?:-|$)/);
  return match?.[1] ?? null;
}

/** States available for State MoE / programme scope, excluding those already onboarded. */
export function nigeriaAvailableStates(existingStateCodes: Iterable<string>): typeof NIGERIA_STATES {
  const taken = new Set(
    [...existingStateCodes].map((code) => code.trim().toUpperCase()).filter(Boolean),
  );
  return NIGERIA_STATES.filter((state) => !taken.has(state.code));
}

export function nigeriaLgaSelectOptions(
  stateCode?: string | null,
  existingJurisdictionCodes: Iterable<string> = [],
  currentCode?: string | null,
): Array<{ code: string; name: string }> {
  const taken = new Set(
    [...existingJurisdictionCodes].map((code) => code.trim().toUpperCase()).filter(Boolean),
  );
  const current = currentCode?.trim().toUpperCase() || null;
  return nigeriaLgasForState(stateCode)
    .map((name) => ({
      code: nigeriaLgaJurisdictionCode(stateCode!, name),
      name,
    }))
    .filter((row) => !taken.has(row.code) || row.code === current);
}

export function nigeriaStateSlug(stateCode: string): string {
  const name = nigeriaStateName(stateCode).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return name.replace(/^-|-$/g, '') || stateCode.slice(3).toLowerCase();
}
