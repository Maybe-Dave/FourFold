import { createHash } from "node:crypto";

export type UnitName = "Children" | "Teenagers" | "Youth" | "Men" | "Women";
export type ServiceGroup = "adults" | "teens" | "children";
export type DepartmentName =
  | "Prayer"
  | "Choir"
  | "Ushering"
  | "Welfare"
  | "Security";
export type Gender = "male" | "female";
export type PhoneOwner = "self" | "parent";
export type MemberStatus = "first_timer" | "member" | "inactive";
export type InactiveReason = "moved_away" | "passed_away" | "other";
export type AppRole =
  | "super_admin"
  | "attendance_taker"
  | "editor"
  | "welfare"
  | "viewer";

export type SeedMember = {
  id: string;
  key: string;
  fullName: string;
  phone: string;
  phoneOwner: PhoneOwner;
  gender: Gender;
  birthday: string;
  address: string;
  email: string | null;
  unitName: UnitName;
  status: MemberStatus;
  inactiveReason: InactiveReason | null;
  firstVisitOn: string;
  becameMemberOn: string | null;
  /** Exact P/A pattern aligned to SUNDAYS.slice(firstSundayIndex). */
  firstSundayIndex: number;
  attendancePattern: string;
};

export type SeedLoginSpec = {
  email: string;
  fullName: string;
  role: AppRole;
  leaderUnitName: UnitName | null;
  memberId: string;
};

export type SeedTitle = {
  id: string;
  memberId: string;
  name: string;
  level: "leader" | "assistant" | "other";
  departmentName: DepartmentName | null;
  unitName: UnitName | null;
  startsOn: string;
  endsOn: string | null;
};

export type SeedSpecialDate = {
  id: string;
  memberId: string;
  kind: "wedding_anniversary";
  label: string;
  date: string;
};

export type SeedMemberDepartment = {
  id: string;
  memberId: string;
  departmentName: DepartmentName;
};

export type SeedService = {
  id: string;
  kind: "sunday" | "midweek" | "friday";
  serviceDate: string;
  startTime: string;
  name: string;
};

export type SeedAttendanceList = {
  id: string;
  serviceId: string;
  serviceDate: string;
  serviceGroup: ServiceGroup;
  takerEmail: string;
  approverEmail: string;
  assignedAt: string;
  confirmedAt: string;
  submittedAt: string;
  receivedAt: string;
  approvedAt: string;
  lastSubmissionId: string;
};

export type SeedAttendanceMark = {
  id: string;
  listId: string;
  memberId: string;
  unitName: UnitName;
  present: boolean;
};

export type SeedHeadcount = {
  id: string;
  serviceId: string;
  serviceGroup: ServiceGroup;
  count: number;
  enteredByEmail: string;
};

export type TestPersonSpec = {
  number: number;
  fullName: string;
  unitName: UnitName;
  gender: Gender;
  status: MemberStatus;
  firstSundayIndex: number;
  firstVisitOn: string;
  pattern: string;
  expectedResult: string;
};

export const SUNDAYS: string[] = [
  "2026-09-06",
  "2026-09-13",
  "2026-09-20",
  "2026-09-27",
  "2026-10-04",
  "2026-10-11",
  "2026-10-18",
  "2026-10-25",
  "2026-11-01",
  "2026-11-08",
  "2026-11-15",
  "2026-11-22",
  "2026-11-29",
  "2026-12-06",
  "2026-12-13",
  "2026-12-20",
];

const MIDWEEK_DATES = ["2026-09-16", "2026-10-14", "2026-11-11", "2026-12-09"];
const FRIDAY_DATES = ["2026-09-25", "2026-10-23", "2026-11-20", "2026-12-18"];

export const TEST_PEOPLE: TestPersonSpec[] = [
  {
    number: 1,
    fullName: "Urgent One",
    unitName: "Men",
    gender: "male",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2024-03-10",
    pattern: "PPPPPPPPPPPPPAAA",
    expectedResult: "urgent",
  },
  {
    number: 2,
    fullName: "Urgent Two",
    unitName: "Women",
    gender: "female",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2024-05-12",
    pattern: "PPPPPAPPAPPAAAAA",
    expectedResult: "urgent",
  },
  {
    number: 3,
    fullName: "Checkin One",
    unitName: "Youth",
    gender: "male",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2025-01-19",
    pattern: "PPPPPPPPPPPPPPAA",
    expectedResult: "check in",
  },
  {
    number: 4,
    fullName: "Checkin Two",
    unitName: "Teenagers",
    gender: "female",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2025-02-09",
    pattern: "PPPPPPPAPPPAPPAA",
    expectedResult: "check in",
  },
  {
    number: 5,
    fullName: "Slipping One",
    unitName: "Women",
    gender: "female",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2024-07-07",
    pattern: "PPPPPPPPPPPPAAPA",
    expectedResult: "slipping",
  },
  {
    number: 6,
    fullName: "Slipping Two",
    unitName: "Children",
    gender: "male",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2024-09-15",
    pattern: "PAPAPAAPAPAPAPAA",
    expectedResult: "slipping",
  },
  {
    number: 7,
    fullName: "New One",
    unitName: "Youth",
    gender: "female",
    status: "first_timer",
    firstSundayIndex: 13,
    firstVisitOn: "2026-12-06",
    pattern: "PAA",
    expectedResult: "new",
  },
  {
    number: 8,
    fullName: "New Two",
    unitName: "Teenagers",
    gender: "male",
    status: "first_timer",
    firstSundayIndex: 11,
    firstVisitOn: "2026-11-22",
    pattern: "PAAAA",
    expectedResult: "new",
  },
  {
    number: 9,
    fullName: "Long One",
    unitName: "Men",
    gender: "male",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2023-11-05",
    pattern: "PPPPPPPPAAAAAAAA",
    expectedResult: "long absent",
  },
  {
    number: 10,
    fullName: "Long Two",
    unitName: "Children",
    gender: "female",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2024-02-04",
    pattern: "PPPPPPAAAAAAAAAA",
    expectedResult: "long absent",
  },
  {
    number: 11,
    fullName: "Regular One",
    unitName: "Women",
    gender: "female",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2023-06-18",
    pattern: "PPPPPPPPPPPPPPPP",
    expectedResult: "no group",
  },
  {
    number: 12,
    fullName: "Irregular One",
    unitName: "Youth",
    gender: "male",
    status: "member",
    firstSundayIndex: 0,
    firstVisitOn: "2025-04-06",
    pattern: "APAAPAAPAAPAPAAA",
    expectedResult: "no group",
  },
];

export const UNIT_SERVICE_GROUP: Record<UnitName, ServiceGroup> = {
  Children: "children",
  Teenagers: "teens",
  Youth: "adults",
  Men: "adults",
  Women: "adults",
};

const DEPARTMENTS: DepartmentName[] = [
  "Prayer",
  "Choir",
  "Ushering",
  "Welfare",
  "Security",
];

const MALE_FIRST_NAMES = [
  "Adebayo",
  "Adegoke",
  "Adewale",
  "Babajide",
  "Babatunde",
  "Chibuzo",
  "Chidi",
  "Chinedu",
  "Chukwudi",
  "Damilola",
  "Ebenezer",
  "Emeka",
  "Femi",
  "Gbolahan",
  "Ibrahim",
  "Ifeanyi",
  "Ikechukwu",
  "Jide",
  "Kayode",
  "Kelechi",
  "Kolawole",
  "Kunle",
  "Mayowa",
  "Musa",
  "Nnamdi",
  "Obinna",
  "Olanrewaju",
  "Olumide",
  "Rotimi",
  "Seyi",
  "Tobi",
  "Tunde",
  "Uche",
  "Wale",
  "Yusuf",
];

const FEMALE_FIRST_NAMES = [
  "Abimbola",
  "Adaeze",
  "Adaobi",
  "Aisha",
  "Amaka",
  "Bimpe",
  "Bukola",
  "Chioma",
  "Damilare",
  "Ebele",
  "Eniola",
  "Folake",
  "Funke",
  "Halima",
  "Ifeoma",
  "Jumoke",
  "Kemi",
  "Modupe",
  "Ngozi",
  "Nkechi",
  "Nneka",
  "Oluwakemi",
  "Oluwatosin",
  "Omolola",
  "Ope",
  "Rukayat",
  "Sade",
  "Shade",
  "Temitope",
  "Titilayo",
  "Tolu",
  "Ugochi",
  "Wuraola",
  "Yewande",
  "Zainab",
];

const SURNAMES = [
  "Abiola",
  "Adebisi",
  "Adegboye",
  "Adejumo",
  "Adeleke",
  "Adesina",
  "Adeyemi",
  "Afolabi",
  "Agboola",
  "Ajayi",
  "Akande",
  "Akinyemi",
  "Alabi",
  "Anene",
  "Arowolo",
  "Balogun",
  "Bello",
  "Daramola",
  "Eze",
  "Fagbemi",
  "Ibekwe",
  "Lawal",
  "Madu",
  "Nwosu",
  "Ogunleye",
  "Okafor",
  "Okeke",
  "Oladipo",
  "Olawale",
  "Oni",
  "Onyeka",
  "Owoeye",
  "Oyelowo",
  "Salami",
  "Sanni",
  "Umeh",
];

const STREETS = [
  "Adeola Odeku Close",
  "Allen Avenue",
  "Awolowo Road",
  "Bode Thomas Street",
  "Broad Street",
  "Herbert Macaulay Way",
  "Isaac John Street",
  "Joel Ogunnaike Street",
  "Ogunlana Drive",
  "Opebi Road",
  "Toyin Street",
  "Unity Road",
];

const AREAS = [
  "Ikeja, Lagos",
  "Surulere, Lagos",
  "Yaba, Lagos",
  "Gbagada, Lagos",
  "Magodo, Lagos",
  "Ogba, Lagos",
  "Maryland, Lagos",
  "Isolo, Lagos",
];

const LOGIN_SPECS: Array<{
  email: string;
  fullName: string;
  role: AppRole;
  leaderUnitName: UnitName | null;
  preferredUnit: UnitName;
  requiredGender?: Gender;
}> = [
  { email: "superadmin1@example.com", fullName: "Super Admin One", role: "super_admin", leaderUnitName: null, preferredUnit: "Men" },
  { email: "superadmin2@example.com", fullName: "Super Admin Two", role: "super_admin", leaderUnitName: null, preferredUnit: "Women" },
  { email: "editor1@example.com", fullName: "Editor One", role: "editor", leaderUnitName: null, preferredUnit: "Men" },
  { email: "editor2@example.com", fullName: "Editor Two", role: "editor", leaderUnitName: null, preferredUnit: "Women" },
  { email: "taker1@example.com", fullName: "Taker One", role: "attendance_taker", leaderUnitName: null, preferredUnit: "Youth" },
  { email: "taker2@example.com", fullName: "Taker Two", role: "attendance_taker", leaderUnitName: null, preferredUnit: "Youth" },
  { email: "taker3@example.com", fullName: "Taker Three", role: "attendance_taker", leaderUnitName: null, preferredUnit: "Youth" },
  { email: "welfare1@example.com", fullName: "Welfare One", role: "welfare", leaderUnitName: null, preferredUnit: "Women" },
  { email: "welfare2@example.com", fullName: "Welfare Two", role: "welfare", leaderUnitName: null, preferredUnit: "Men" },
  { email: "viewer1@example.com", fullName: "Viewer One", role: "viewer", leaderUnitName: null, preferredUnit: "Youth" },
  { email: "leader.children@example.com", fullName: "Children Leader", role: "viewer", leaderUnitName: "Children", preferredUnit: "Women" },
  { email: "leader.teenagers@example.com", fullName: "Teenagers Leader", role: "viewer", leaderUnitName: "Teenagers", preferredUnit: "Youth" },
  // A man in the Men unit who holds a Youth title and leads Youth follow-up.
  { email: "leader.youth@example.com", fullName: "Youth Leader", role: "viewer", leaderUnitName: "Youth", preferredUnit: "Men", requiredGender: "male" },
  { email: "leader.men@example.com", fullName: "Men Leader", role: "viewer", leaderUnitName: "Men", preferredUnit: "Men", requiredGender: "male" },
  { email: "leader.women@example.com", fullName: "Women Leader", role: "viewer", leaderUnitName: "Women", preferredUnit: "Women", requiredGender: "female" },
];

export const SEED_LOGIN_EMAILS = LOGIN_SPECS.map((s) => s.email);

/** Deterministic UUID derived from SHA-256 of a stable string key. */
export function deterministicUuid(key: string): string {
  const hash = createHash("sha256").update(`fourfold-stage3:${key}`).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5 marker
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** Deterministic PRNG (Mulberry32). Never uses Math.random() or current time. */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function makePhone(counter: number): string {
  return `+234000${String(counter).padStart(7, "0")}`;
}

function makeBirthday(year: number, dayOffset: number): string {
  const d = new Date(Date.UTC(year, 0, 1));
  d.setUTCDate(d.getUTCDate() + (dayOffset % 364));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function makeDateInPast(baseYear: number, offsetDays: number): string {
  const d = new Date(Date.UTC(baseYear, 0, 5));
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function makeAddress(rng: () => number, index: number): string {
  const houseNo = 1 + ((index * 7 + Math.floor(rng() * 5)) % 95);
  const street = STREETS[Math.floor(rng() * STREETS.length)];
  const area = AREAS[Math.floor(rng() * AREAS.length)];
  return `${houseNo} ${street}, ${area}`;
}

function generatePattern(
  rng: () => number,
  length: number,
  attendProb: number
): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += rng() < attendProb ? "P" : "A";
  }
  return out;
}

function buildNamePool(firstNames: string[], rng: () => number): string[] {
  const pool: string[] = [];
  for (const first of firstNames) {
    for (const last of SURNAMES) {
      pool.push(`${first} ${last}`);
    }
  }
  // Fisher-Yates shuffle with deterministic RNG
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function makeBirthdayForUnit(
  unitName: UnitName,
  rng: () => number,
  spreadIndex: number
): string {
  // Ages relative to 2026: Children 4-12, Teenagers 13-18, Youth 19-34, Men/Women 30-69.
  let year: number;
  switch (unitName) {
    case "Children":
      year = 2014 + Math.floor(rng() * 9);
      break;
    case "Teenagers":
      year = 2008 + Math.floor(rng() * 6);
      break;
    case "Youth":
      year = 1992 + Math.floor(rng() * 16);
      break;
    case "Men":
    case "Women":
      year = 1957 + Math.floor(rng() * 40);
      break;
  }
  // Spread across all 365 days deterministically.
  return makeBirthday(year, spreadIndex * 19 + Math.floor(rng() * 17));
}

export type SeedDataset = {
  members: SeedMember[];
  loginSpecs: SeedLoginSpec[];
  memberDepartments: SeedMemberDepartment[];
  titles: SeedTitle[];
  specialDates: SeedSpecialDate[];
  services: SeedService[];
  attendanceLists: SeedAttendanceList[];
  attendanceMarks: SeedAttendanceMark[];
  headcounts: SeedHeadcount[];
};

export function buildSeedDataset(): SeedDataset {
  const rng = createRng(20261224);
  const maleNames = buildNamePool(MALE_FIRST_NAMES, rng);
  const femaleNames = buildNamePool(FEMALE_FIRST_NAMES, rng);
  const usedNames = new Set<string>();

  let maleIdx = 0;
  let femaleIdx = 0;
  const nextUniqueName = (gender: Gender): string => {
    const pool = gender === "male" ? maleNames : femaleNames;
    while (true) {
      const candidate = gender === "male" ? pool[maleIdx++] : pool[femaleIdx++];
      if (!candidate) {
        throw new Error("Exhausted deterministic name pool");
      }
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
  };

  let phoneCounter = 1;
  const nextPhone = () => makePhone(phoneCounter++);

  // Reserve 12 shared parent phones for 12 Children/Teenagers sibling pairs (24 people).
  const sharedParentPhones: string[] = [];
  for (let i = 0; i < 12; i++) {
    sharedParentPhones.push(nextPhone());
  }

  const members: SeedMember[] = [];
  const usedEmails = new Set<string>();

  const makeMemberEmail = (fullName: string, key: string): string => {
    const slug = fullName.toLowerCase().replace(/[^a-z0-9]+/g, ".");
    let candidate = `${slug}@example.com`;
    let n = 2;
    while (usedEmails.has(candidate)) {
      candidate = `${slug}.${n}@example.com`;
      n++;
    }
    if (!candidate.endsWith("@example.com")) {
      throw new Error(`Invalid seed email for ${key}`);
    }
    usedEmails.add(candidate);
    return candidate;
  };

  // 1. Add the 12 exact test people.
  for (const tp of TEST_PEOPLE) {
    usedNames.add(tp.fullName);
    const key = `test-person-${tp.number}`;
    const isMinor = tp.unitName === "Children" || tp.unitName === "Teenagers";
    members.push({
      id: deterministicUuid(`member:${key}`),
      key,
      fullName: tp.fullName,
      phone: nextPhone(),
      phoneOwner: isMinor ? "parent" : "self",
      gender: tp.gender,
      birthday: makeBirthdayForUnit(tp.unitName, rng, tp.number * 3),
      address: makeAddress(rng, tp.number),
      email: tp.unitName === "Children" ? null : makeMemberEmail(tp.fullName, key),
      unitName: tp.unitName,
      status: tp.status,
      inactiveReason: null,
      firstVisitOn: tp.firstVisitOn,
      becameMemberOn:
        tp.status === "member" ? makeDateInPast(2025, tp.number * 14) : null,
      firstSundayIndex: tp.firstSundayIndex,
      attendancePattern: tp.pattern,
    });
  }

  // Unit target totals: Children 60, Teenagers 50, Youth 80, Men 50, Women 60 (sum = 300).
  const remainingByUnit: Record<UnitName, number> = {
    Children: 60 - members.filter((m) => m.unitName === "Children").length, // 58
    Teenagers: 50 - members.filter((m) => m.unitName === "Teenagers").length, // 48
    Youth: 80 - members.filter((m) => m.unitName === "Youth").length, // 77
    Men: 50 - members.filter((m) => m.unitName === "Men").length, // 48
    Women: 60 - members.filter((m) => m.unitName === "Women").length, // 57
  };

  // 2. Add the 8 remaining first-timers: 4 on 2026-12-20 (P), 4 on 2026-12-13 (2 PP, 2 PA).
  const extraFirstTimers: Array<{
    unitName: UnitName;
    gender: Gender;
    firstSundayIndex: number;
    firstVisitOn: string;
    pattern: string;
  }> = [
    { unitName: "Youth", gender: "male", firstSundayIndex: 15, firstVisitOn: "2026-12-20", pattern: "P" },
    { unitName: "Men", gender: "male", firstSundayIndex: 15, firstVisitOn: "2026-12-20", pattern: "P" },
    { unitName: "Women", gender: "female", firstSundayIndex: 15, firstVisitOn: "2026-12-20", pattern: "P" },
    { unitName: "Children", gender: "female", firstSundayIndex: 15, firstVisitOn: "2026-12-20", pattern: "P" },
    { unitName: "Youth", gender: "female", firstSundayIndex: 14, firstVisitOn: "2026-12-13", pattern: "PP" },
    { unitName: "Youth", gender: "male", firstSundayIndex: 14, firstVisitOn: "2026-12-13", pattern: "PP" },
    { unitName: "Women", gender: "female", firstSundayIndex: 14, firstVisitOn: "2026-12-13", pattern: "PA" },
    { unitName: "Teenagers", gender: "male", firstSundayIndex: 14, firstVisitOn: "2026-12-13", pattern: "PA" },
  ];

  extraFirstTimers.forEach((ft, idx) => {
    const key = `first-timer-${idx + 1}`;
    const fullName = nextUniqueName(ft.gender);
    const isChild = ft.unitName === "Children";
    members.push({
      id: deterministicUuid(`member:${key}`),
      key,
      fullName,
      phone: nextPhone(),
      phoneOwner: isChild || ft.unitName === "Teenagers" ? "parent" : "self",
      gender: ft.gender,
      birthday: makeBirthdayForUnit(ft.unitName, rng, 40 + idx * 5),
      address: makeAddress(rng, 20 + idx),
      email: isChild ? null : makeMemberEmail(fullName, key),
      unitName: ft.unitName,
      status: "first_timer",
      inactiveReason: null,
      firstVisitOn: ft.firstVisitOn,
      becameMemberOn: null,
      firstSundayIndex: ft.firstSundayIndex,
      attendancePattern: ft.pattern,
    });
    remainingByUnit[ft.unitName] -= 1;
  });

  // 3. Add the 5 inactive members (3 moved_away, 2 passed_away), marked on first 8 Sundays only.
  const inactiveSpecs: Array<{
    unitName: UnitName;
    gender: Gender;
    reason: InactiveReason;
    pattern: string;
  }> = [
    { unitName: "Youth", gender: "male", reason: "moved_away", pattern: "PPPPPPPA" },
    { unitName: "Women", gender: "female", reason: "moved_away", pattern: "PPPPAPPP" },
    { unitName: "Teenagers", gender: "female", reason: "moved_away", pattern: "PPPAPPPP" },
    { unitName: "Men", gender: "male", reason: "passed_away", pattern: "PPPPPPPP" },
    { unitName: "Youth", gender: "female", reason: "passed_away", pattern: "PPPPPPAP" },
  ];

  inactiveSpecs.forEach((spec, idx) => {
    const key = `inactive-${idx + 1}`;
    const fullName = nextUniqueName(spec.gender);
    members.push({
      id: deterministicUuid(`member:${key}`),
      key,
      fullName,
      phone: nextPhone(),
      phoneOwner: spec.unitName === "Teenagers" ? "parent" : "self",
      gender: spec.gender,
      birthday: makeBirthdayForUnit(spec.unitName, rng, 85 + idx * 7),
      address: makeAddress(rng, 40 + idx),
      email: null,
      unitName: spec.unitName,
      status: "inactive",
      inactiveReason: spec.reason,
      firstVisitOn: makeDateInPast(2023, idx * 20),
      becameMemberOn: makeDateInPast(2023, 60 + idx * 20),
      firstSundayIndex: 0,
      attendancePattern: spec.pattern,
    });
    remainingByUnit[spec.unitName] -= 1;
  });

  // 4. Fill out the remaining 275 regular/irregular active members.
  const unitOrder: UnitName[] = ["Children", "Teenagers", "Youth", "Men", "Women"];
  let childSiblingAssigned = 0;
  let teenSiblingAssigned = 0;
  let memberSeq = 1;
  let emailCount = members.filter((m) => m.email !== null).length;
  const targetEmailCount = 100; // ~1/3 of 300

  for (const unitName of unitOrder) {
    const count = remainingByUnit[unitName];
    for (let i = 0; i < count; i++) {
      const gender: Gender =
        unitName === "Men"
          ? "male"
          : unitName === "Women"
            ? "female"
            : i % 2 === 0
              ? "male"
              : "female";

      const key = `member-${unitName.toLowerCase()}-${i + 1}`;
      const fullName = nextUniqueName(gender);

      let phone: string;
      let phoneOwner: PhoneOwner = "self";
      if (unitName === "Children") {
        phoneOwner = "parent";
        if (childSiblingAssigned < sharedParentPhones.length) {
          phone = sharedParentPhones[childSiblingAssigned++];
        } else {
          phone = nextPhone();
        }
      } else if (unitName === "Teenagers") {
        if (teenSiblingAssigned < sharedParentPhones.length) {
          phoneOwner = "parent";
          phone = sharedParentPhones[teenSiblingAssigned++];
        } else if (i < 24) {
          phoneOwner = "parent";
          phone = nextPhone();
        } else {
          phone = nextPhone();
        }
      } else {
        phone = nextPhone();
      }

      // Most people regular (0.85-0.96), realistic mix of moderately irregular (0.55-0.75).
      const roll = rng();
      const attendProb = roll < 0.72 ? 0.9 : roll < 0.9 ? 0.74 : 0.56;
      const pattern = generatePattern(rng, 16, attendProb);

      let email: string | null = null;
      if (
        unitName !== "Children" &&
        emailCount < targetEmailCount &&
        (unitName === "Youth" || unitName === "Men" || unitName === "Women")
      ) {
        email = makeMemberEmail(fullName, key);
        emailCount++;
      }

      members.push({
        id: deterministicUuid(`member:${key}`),
        key,
        fullName,
        phone,
        phoneOwner,
        gender,
        birthday: makeBirthdayForUnit(unitName, rng, memberSeq * 2),
        address: makeAddress(rng, 100 + memberSeq),
        email,
        unitName,
        status: "member",
        inactiveReason: null,
        firstVisitOn: makeDateInPast(2023 + (memberSeq % 3), (memberSeq * 11) % 240),
        becameMemberOn: makeDateInPast(2024 + (memberSeq % 2), (memberSeq * 13) % 240),
        firstSundayIndex: 0,
        attendancePattern: pattern,
      });
      memberSeq++;
    }
  }

  // 5. Assign 15 test logins to 15 distinct active adult dummy members (excluding test people).
  const usedLoginMemberIds = new Set<string>();
  const pickAdultMember = (preferredUnit: UnitName, requiredGender?: Gender): SeedMember => {
    const candidate = members.find(
      (m) =>
        m.status === "member" &&
        !m.key.startsWith("test-person-") &&
        !usedLoginMemberIds.has(m.id) &&
        m.unitName === preferredUnit &&
        (requiredGender ? m.gender === requiredGender : true)
    );
    if (!candidate) {
      throw new Error(`No available adult member for login (${preferredUnit})`);
    }
    usedLoginMemberIds.add(candidate.id);
    return candidate;
  };

  const loginSpecs: SeedLoginSpec[] = LOGIN_SPECS.map((spec) => {
    const member = pickAdultMember(spec.preferredUnit, spec.requiredGender);
    return {
      email: spec.email,
      fullName: spec.fullName,
      role: spec.role,
      leaderUnitName: spec.leaderUnitName,
      memberId: member.id,
    };
  });

  // 6. Departments: zero children; >= 10 people in each department; adults in 0, 1, 2, or 3 departments.
  const memberDepartments: SeedMemberDepartment[] = [];
  const deptEligible = members.filter(
    (m) =>
      m.status === "member" &&
      (m.unitName === "Youth" || m.unitName === "Men" || m.unitName === "Women")
  );
  const deptPairs = new Set<string>();
  const addDept = (memberId: string, departmentName: DepartmentName) => {
    const pairKey = `${memberId}:${departmentName}`;
    if (deptPairs.has(pairKey)) return;
    deptPairs.add(pairKey);
    memberDepartments.push({
      id: deterministicUuid(`member-dept:${pairKey}`),
      memberId,
      departmentName,
    });
  };

  // Ensure ~18-24 people per department, with some adults in 2 or 3 and some in none.
  deptEligible.forEach((m, idx) => {
    const mod = idx % 10;
    const numDepts = mod <= 3 ? 0 : mod <= 6 ? 1 : mod <= 8 ? 2 : 3;
    for (let d = 0; d < numDepts; d++) {
      const dept = DEPARTMENTS[(idx + d * 2) % DEPARTMENTS.length];
      addDept(m.id, dept);
    }
  });

  // 7. Titles (exact count: 12): 5 dept heads, 5 unit leaders matching the 5 leader logins,
  // 1 assistant, and 1 past ended title.
  const titles: SeedTitle[] = [];
  const deptHeadIds: string[] = [];

  DEPARTMENTS.forEach((dept, idx) => {
    const deptMemberId = memberDepartments.find(
      (md) => md.departmentName === dept && !deptHeadIds.includes(md.memberId)
    )?.memberId;
    if (!deptMemberId) {
      throw new Error(`No member found for department head: ${dept}`);
    }
    deptHeadIds.push(deptMemberId);
    titles.push({
      id: deterministicUuid(`title:dept-head:${dept}`),
      memberId: deptMemberId,
      name: `Head of ${dept}`,
      level: "leader",
      departmentName: dept,
      unitName: null,
      startsOn: `2025-01-0${idx + 1}`,
      endsOn: null,
    });
  });

  const leaderLogins = loginSpecs.filter((l) => l.leaderUnitName !== null);
  for (const leader of leaderLogins) {
    const unitName = leader.leaderUnitName!;
    titles.push({
      id: deterministicUuid(`title:unit-leader:${unitName}`),
      memberId: leader.memberId,
      name: `${unitName} Unit Leader`,
      level: "leader",
      departmentName: null,
      unitName,
      startsOn: "2025-01-10",
      endsOn: null,
    });
  }

  // 1 assistant title (Choir assistant)
  const choirAssistantId = memberDepartments.find(
    (md) => md.departmentName === "Choir" && !deptHeadIds.includes(md.memberId)
  )?.memberId;
  if (!choirAssistantId) {
    throw new Error("No member available for Choir assistant title");
  }
  titles.push({
    id: deterministicUuid("title:assistant:choir"),
    memberId: choirAssistantId,
    name: "Assistant Choir Director",
    level: "assistant",
    departmentName: "Choir",
    unitName: null,
    startsOn: "2025-06-01",
    endsOn: null,
  });

  // 1 past ended title
  const pastTitleMember = members.find(
    (m) =>
      m.status === "member" &&
      m.unitName === "Youth" &&
      !m.key.startsWith("test-person-") &&
      !usedLoginMemberIds.has(m.id)
  );
  if (!pastTitleMember) {
    throw new Error("No member available for past title");
  }
  titles.push({
    id: deterministicUuid("title:past:ushering"),
    memberId: pastTitleMember.id,
    name: "Former Youth Coordinator",
    level: "other",
    departmentName: null,
    unitName: "Youth",
    startsOn: "2024-01-01",
    endsOn: "2025-12-31",
  });

  // 8. Special dates: 40 wedding anniversaries for Men and Women only (20 each).
  const specialDates: SeedSpecialDate[] = [];
  const marriedMen = members
    .filter((m) => m.unitName === "Men" && m.status === "member")
    .slice(0, 20);
  const marriedWomen = members
    .filter((m) => m.unitName === "Women" && m.status === "member")
    .slice(0, 20);

  [...marriedMen, ...marriedWomen].forEach((m, idx) => {
    specialDates.push({
      id: deterministicUuid(`special-date:anniversary:${m.key}`),
      memberId: m.id,
      kind: "wedding_anniversary",
      label: "Wedding Anniversary",
      date: makeBirthday(2000 + (idx % 22), idx * 9 + 5),
    });
  });

  // 9. Services: 16 Sundays, 4 midweek (Wednesdays), 4 Fridays.
  const services: SeedService[] = [];
  const attendanceLists: SeedAttendanceList[] = [];
  const attendanceMarks: SeedAttendanceMark[] = [];
  const headcounts: SeedHeadcount[] = [];

  const groups: Array<{ group: ServiceGroup; takerEmail: string }> = [
    { group: "adults", takerEmail: "taker1@example.com" },
    { group: "teens", takerEmail: "taker2@example.com" },
    { group: "children", takerEmail: "taker3@example.com" },
  ];

  SUNDAYS.forEach((sundayDate, sundayIdx) => {
    const serviceId = deterministicUuid(`service:sunday:${sundayDate}`);
    services.push({
      id: serviceId,
      kind: "sunday",
      serviceDate: sundayDate,
      startTime: "08:00",
      name: `Sunday Service (${sundayDate})`,
    });

    const approverEmail =
      sundayIdx % 2 === 0 ? "editor1@example.com" : "editor2@example.com";

    for (const { group, takerEmail } of groups) {
      const listId = deterministicUuid(`attendance-list:${sundayDate}:${group}`);
      attendanceLists.push({
        id: listId,
        serviceId,
        serviceDate: sundayDate,
        serviceGroup: group,
        takerEmail,
        approverEmail,
        assignedAt: `${sundayDate}T06:00:00Z`,
        confirmedAt: `${sundayDate}T07:30:00Z`,
        submittedAt: `${sundayDate}T10:30:00Z`,
        receivedAt: `${sundayDate}T10:31:00Z`,
        approvedAt: `${sundayDate}T11:30:00Z`,
        lastSubmissionId: `seed-sub-${sundayDate}-${group}`,
      });

      for (const m of members) {
        if (UNIT_SERVICE_GROUP[m.unitName] !== group) continue;
        const offset = sundayIdx - m.firstSundayIndex;
        if (offset < 0 || offset >= m.attendancePattern.length) continue;

        const present = m.attendancePattern[offset] === "P";
        attendanceMarks.push({
          id: deterministicUuid(`mark:${sundayDate}:${m.key}`),
          listId,
          memberId: m.id,
          unitName: m.unitName,
          present,
        });
      }
    }
  });

  MIDWEEK_DATES.forEach((date, idx) => {
    const serviceId = deterministicUuid(`service:midweek:${date}`);
    services.push({
      id: serviceId,
      kind: "midweek",
      serviceDate: date,
      startTime: "18:00",
      name: `Midweek Service (${date})`,
    });
    const enteredByEmail =
      idx % 2 === 0 ? "editor1@example.com" : "editor2@example.com";
    headcounts.push(
      { id: deterministicUuid(`headcount:${date}:adults`), serviceId, serviceGroup: "adults", count: 82 + Math.floor(rng() * 35), enteredByEmail },
      { id: deterministicUuid(`headcount:${date}:teens`), serviceId, serviceGroup: "teens", count: 16 + Math.floor(rng() * 14), enteredByEmail },
      { id: deterministicUuid(`headcount:${date}:children`), serviceId, serviceGroup: "children", count: 14 + Math.floor(rng() * 16), enteredByEmail }
    );
  });

  FRIDAY_DATES.forEach((date, idx) => {
    const serviceId = deterministicUuid(`service:friday:${date}`);
    services.push({
      id: serviceId,
      kind: "friday",
      serviceDate: date,
      startTime: "18:00",
      name: `Friday Service (${date})`,
    });
    const enteredByEmail =
      idx % 2 === 0 ? "editor2@example.com" : "editor1@example.com";
    headcounts.push(
      { id: deterministicUuid(`headcount:${date}:adults`), serviceId, serviceGroup: "adults", count: 95 + Math.floor(rng() * 40), enteredByEmail },
      { id: deterministicUuid(`headcount:${date}:teens`), serviceId, serviceGroup: "teens", count: 20 + Math.floor(rng() * 15), enteredByEmail },
      { id: deterministicUuid(`headcount:${date}:children`), serviceId, serviceGroup: "children", count: 18 + Math.floor(rng() * 14), enteredByEmail }
    );
  });

  return {
    members,
    loginSpecs,
    memberDepartments,
    titles,
    specialDates,
    services,
    attendanceLists,
    attendanceMarks,
    headcounts,
  };
}
