import path from "node:path";
import writeXlsxFile from "write-excel-file/node";
import type { Column } from "write-excel-file/node";

// Writes member-template.xlsx: the sheet the church fills with its real member
// list. One example row shows the expected format. Fill it, delete the example,
// export to CSV, then run `npm run import:members -- <file.csv>`.

type Row = {
  full_name: string;
  phone: string;
  gender: string;
  unit: string;
  birthday: string;
  address: string;
  email: string;
  phone_owner: string;
  departments: string;
};

const EXAMPLE: Row = {
  full_name: "Jane Example (delete this row)",
  phone: "+2348012345678",
  gender: "female",
  unit: "Women",
  birthday: "1990-04-15",
  address: "12 Church Street",
  email: "jane@example.org",
  phone_owner: "self",
  departments: "Choir; Ushering",
};

const columns: Column<Row>[] = [
  { header: "Full name", type: String, value: (r) => r.full_name, width: 24 },
  { header: "Phone (+234...)", type: String, value: (r) => r.phone, width: 18 },
  { header: "Gender (male/female)", type: String, value: (r) => r.gender, width: 18 },
  {
    header: "Unit (Children/Teenagers/Youth/Men/Women)",
    type: String,
    value: (r) => r.unit,
    width: 34,
  },
  { header: "Birthday (YYYY-MM-DD)", type: String, value: (r) => r.birthday, width: 20 },
  { header: "Address", type: String, value: (r) => r.address, width: 28 },
  { header: "Email", type: String, value: (r) => r.email, width: 24 },
  {
    header: "Phone owner (self/parent)",
    type: String,
    value: (r) => r.phone_owner,
    width: 22,
  },
  {
    header: "Departments (separate with ;)",
    type: String,
    value: (r) => r.departments,
    width: 30,
  },
];

async function main(): Promise<void> {
  const outPath = path.resolve(process.cwd(), "member-template.xlsx");
  await writeXlsxFile([EXAMPLE], { columns }).toFile(outPath);
  console.log(`Template written: ${path.relative(process.cwd(), outPath)}`);
  console.log("Fill it in, delete the example row, save as CSV, then run import:members.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
