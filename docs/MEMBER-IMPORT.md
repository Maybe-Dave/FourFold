# Importing the real member list

A small flow for loading the church's existing members into the **production**
database. Point `SUPABASE_DB_HOST`, `SUPABASE_DB_USER`, `SUPABASE_DB_PASSWORD` at
the production project before you start.

## 1. Make the template

```
npm run template:members
```

This writes `member-template.xlsx` with these columns:

| Column | Notes |
|---|---|
| Full name | Required |
| Phone | Required, international form, e.g. `+2348012345678` |
| Gender | `male` or `female` |
| Unit | One of Children, Teenagers, Youth, Men, Women |
| Birthday | `YYYY-MM-DD`, optional |
| Address | Optional |
| Email | Optional |
| Phone owner | `self` or `parent` (use `parent` for children/teens) |
| Departments | Separate several with `;`, e.g. `Choir; Ushering`. Optional |

Imported people are created as full **members** (not first-timers). A member's
gender must match their unit (for example only women go in the Women unit), and
each department name must already exist and be active.

## 2. Fill it in, then export to CSV

Fill the sheet, **delete the example row**, and save it as CSV
(Excel: *File → Save As → CSV*).

## 3. Trial, then import

Always do the 10-person trial first:

```
npm run import:members -- members.csv --limit 10 --dry-run   # validate only
npm run import:members -- members.csv --limit 10             # import the first 10
```

`--dry-run` validates every row (unit, gender, departments) inside a transaction
that is rolled back, so nothing is saved. A bad row is reported with its line
number. The real run is all-or-nothing: if any row fails, nothing is saved — fix
the reported rows and run again. When the trial looks right, import everyone:

```
npm run import:members -- members.csv
```

> Run the import **once**. There is no duplicate check (one phone can belong to
> several people), so re-running the same file adds the people again.
