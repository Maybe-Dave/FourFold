"use client";

import { unstable_rethrow } from "next/navigation";
import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { ChoiceButtons } from "@/components/choice-buttons";
import { Icon } from "@/components/icons";
import { GROUP_LABELS } from "@/lib/attendance-draft";
import { formatDate, formatLagosDateTime, lagosDate } from "@/lib/dates";
import { searchNames } from "@/lib/name-search";
import type { Enums } from "@/lib/supabase/database.types";
import {
  confirmRegistrationExistingAction,
  confirmRegistrationNewAction,
  rejectRegistrationAction,
  type RegistrationReviewState,
} from "./actions";

type QueueCandidate = {
  id: string;
  full_name: string;
  phone: string;
  gender: Enums<"gender_type">;
  status: Enums<"member_status">;
  unit_id: string;
};

type QueueRegistration = {
  id: string;
  service_group: Enums<"service_group">;
  full_name: string;
  phone: string;
  phone_owner: Enums<"phone_owner_type">;
  gender: Enums<"gender_type">;
  birthday: string | null;
  address: string | null;
  email: string | null;
  unit_id: string | null;
  first_visit_on: string | null;
  created_at: string;
  likely_matches: QueueCandidate[];
};

type Unit = {
  id: string;
  name: string;
  service_group: Enums<"service_group">;
  required_gender: Enums<"gender_type"> | null;
};

type MemberOption = {
  id: string;
  full_name: string;
  phone: string;
  status: Enums<"member_status">;
};

// The units this person may join. Changing the gender changes the choice.
function unitsFor(
  registration: QueueRegistration,
  units: Unit[],
  gender: string
): Unit[] {
  return units.filter((unit) => {
    if (unit.service_group !== registration.service_group) return false;
    if (unit.required_gender && unit.required_gender !== gender) return false;
    if (registration.service_group === "adults") {
      return ["Youth", "Men", "Women"].includes(unit.name);
    }
    return registration.service_group === "teens"
      ? unit.name === "Teenagers"
      : unit.name === "Children";
  });
}

const STATUS_LABELS: Record<Enums<"member_status">, string> = {
  first_timer: "First-timer",
  member: "Member",
  inactive: "Inactive",
};

const REVIEWS = {
  new: confirmRegistrationNewAction,
  existing: confirmRegistrationExistingAction,
  reject: rejectRegistrationAction,
};
type Review = keyof typeof REVIEWS;

const NOT_REVIEWED: RegistrationReviewState = { status: "idle", message: "" };
const MOST_FOUND = 6;
const outlined = "border-control bg-transparent text-ink";

function shownPhone(phone: string): string {
  return phone.replace(/^(\+234)(\d{3})(\d{3})(\d{4})$/, "0$2 $3 $4");
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 border-t border-line py-2.5">
      <dt className="w-24 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

type FormProps = {
  registration: QueueRegistration;
  pending: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function NewPersonForm({
  registration,
  units,
  pending,
  onSubmit,
}: FormProps & { units: Unit[] }) {
  const [values, setValues] = useState({
    fullName: registration.full_name,
    phone: registration.phone,
    phoneOwner: registration.phone_owner as string,
    gender: registration.gender as string,
    birthday: registration.birthday ?? "",
    address: registration.address ?? "",
    email: registration.email ?? "",
    unitId: registration.unit_id ?? "",
    firstVisitOn:
      registration.first_visit_on ?? lagosDate(registration.created_at),
  });
  const [unitMissing, setUnitMissing] = useState(false);
  const set = (change: Partial<typeof values>) =>
    setValues((current) => ({ ...current, ...change }));

  const available = unitsFor(registration, units, values.gender);
  // Teens and children have one unit each, so there is nothing to choose.
  const unitId =
    available.length === 1
      ? available[0].id
      : (available.find(({ id }) => id === values.unitId)?.id ?? "");

  return (
    <form
      // The server checks everything. The browser's own messages cannot show
      // while the details are folded away.
      noValidate
      className="max-w-none"
      onSubmit={(event) => {
        event.preventDefault();
        setUnitMissing(!unitId);
        if (unitId) onSubmit(event);
      }}
    >
      <input type="hidden" name="registration_id" value={registration.id} />
      {available.length === 1 ? (
        <>
          <input type="hidden" name="unit_id" value={unitId} />
          <p className="my-0">
            Joins the <strong>{available[0].name}</strong> unit.
          </p>
        </>
      ) : (
        <ChoiceButtons
          legend="Unit"
          name="unit_id"
          options={available.map(({ id, name }) => ({ value: id, label: name }))}
          value={unitId}
          onChange={(id) => {
            set({ unitId: id });
            setUnitMissing(false);
          }}
          errorId={unitMissing ? "unit-error" : undefined}
        />
      )}
      {unitMissing ? (
        <p role="alert" id="unit-error" className="my-0">
          Choose a unit first.
        </p>
      ) : null}
      <label>
        First visit
        <input
          name="first_visit_on"
          type="date"
          value={values.firstVisitOn}
          onChange={(event) => set({ firstVisitOn: event.target.value })}
        />
        <span className="text-sm font-normal text-muted">
          Change this if they first came on another day.
        </span>
      </label>
      <details className="w-full rounded-lg border border-line px-4">
        <summary className="flex min-h-12 cursor-pointer items-center font-semibold">
          Correct a detail
        </summary>
        <div className="grid gap-4 pb-4">
          <label>
            Full name
            <input
              name="full_name"
              maxLength={160}
              value={values.fullName}
              onChange={(event) => set({ fullName: event.target.value })}
            />
          </label>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              maxLength={30}
              value={values.phone}
              onChange={(event) => set({ phone: event.target.value })}
            />
          </label>
          <label>
            Phone belongs to
            <select
              name="phone_owner"
              value={values.phoneOwner}
              onChange={(event) => set({ phoneOwner: event.target.value })}
            >
              <option value="self">This person</option>
              <option value="parent">Parent or guardian</option>
            </select>
          </label>
          <ChoiceButtons
            legend="Gender"
            name="gender"
            options={[
              { value: "female", label: "Female" },
              { value: "male", label: "Male" },
            ]}
            value={values.gender}
            onChange={(gender) => set({ gender })}
          />
          <label>
            Birthday
            <input
              name="birthday"
              type="date"
              value={values.birthday}
              onChange={(event) => set({ birthday: event.target.value })}
            />
          </label>
          <label>
            Address
            <textarea
              name="address"
              rows={2}
              maxLength={500}
              value={values.address}
              onChange={(event) => set({ address: event.target.value })}
            />
          </label>
          <label>
            Email
            <input
              name="email"
              type="email"
              maxLength={254}
              value={values.email}
              onChange={(event) => set({ email: event.target.value })}
            />
          </label>
        </div>
      </details>
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Add as a new person"}
      </button>
    </form>
  );
}

// One member who may be the person in the registration. What they share is
// said in words, so the two are easy to compare.
function MemberChoice({
  registration,
  member,
  unit,
  pending,
  onSubmit,
}: FormProps & { member: MemberOption; unit?: string }) {
  const [sure, setSure] = useState(false);
  return (
    <li>
      <p className="my-0 font-semibold">{member.full_name}</p>
      <p className="my-0 text-sm text-muted">
        {[unit, STATUS_LABELS[member.status]].filter(Boolean).join(" · ")}
      </p>
      <p className="my-0 text-sm">
        {shownPhone(member.phone)}
        {member.phone === registration.phone ? (
          <span className="font-semibold text-blue"> · Same phone</span>
        ) : null}
      </p>
      {sure ? (
        <form className="mt-2 mb-0" onSubmit={onSubmit}>
          <input type="hidden" name="registration_id" value={registration.id} />
          <input type="hidden" name="member_id" value={member.id} />
          <p className="my-0">
            {registration.full_name} will be linked to {member.full_name}’s
            record, and no new person is added.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={pending}
              className="border-ink bg-ink text-page"
            >
              {pending ? "Saving..." : "Yes, link them"}
            </button>
            <button type="button" onClick={() => setSure(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="mt-2" onClick={() => setSure(true)}>
          Same person
        </button>
      )}
    </li>
  );
}

function FindMember({
  members,
  ...props
}: FormProps & { members: MemberOption[] }) {
  const [query, setQuery] = useState("");
  const digits = query.replace(/\D/g, "").replace(/^0/, "");
  const found = !query.trim()
    ? []
    : digits.length >= 4
      ? members.filter(({ phone }) => phone.includes(digits))
      : searchNames(
          members.map((member) => ({ ...member, name: member.full_name })),
          query
        );

  return (
    <div>
      <label>
        Find a member by name or phone
        <input
          value={query}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {query.trim() ? (
        <p role="status" className="text-sm font-normal text-muted">
          {found.length === 0
            ? "No member found."
            : found.length > MOST_FOUND
              ? `${found.length} found. Type more to narrow it down.`
              : `${found.length} found.`}
        </p>
      ) : null}
      <ul className="mt-2">
        {found.slice(0, MOST_FOUND).map((member) => (
          <MemberChoice key={member.id} member={member} {...props} />
        ))}
      </ul>
    </div>
  );
}

function RejectForm({ registration, pending, onSubmit }: FormProps) {
  const [sure, setSure] = useState(false);
  if (!sure) {
    return (
      <button type="button" className={outlined} onClick={() => setSure(true)}>
        Reject
      </button>
    );
  }
  return (
    <form
      className="my-0 w-full max-w-none rounded-lg bg-surface p-4"
      onSubmit={onSubmit}
    >
      <input type="hidden" name="registration_id" value={registration.id} />
      <p className="my-0">
        Reject {registration.full_name}? Use this for a joke entry or one sent
        twice. They will not be added.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className="border-red bg-transparent text-red">
          {pending ? "Saving..." : "Yes, reject"}
        </button>
        <button type="button" className={outlined} onClick={() => setSure(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function RegistrationReview({
  registration,
  units,
  members,
  onDone,
}: {
  registration: QueueRegistration;
  units: Unit[];
  members: MemberOption[];
  onDone: (message: string) => void;
}) {
  const [state, review, pending] = useActionState(
    async (
      previous: RegistrationReviewState,
      { kind, formData }: { kind: Review; formData: FormData }
    ): Promise<RegistrationReviewState> => {
      try {
        const result = await REVIEWS[kind](previous, formData);
        if (result.status === "success") onDone(result.message);
        return result;
      } catch (error) {
        // Lets Next.js handle its own redirects, such as to the sign-in page.
        unstable_rethrow(error);
        return {
          status: "error",
          message: "Could not save. Check your internet and try again.",
        };
      }
    },
    NOT_REVIEWED
  );
  const matches = registration.likely_matches;
  const [step, setStep] = useState<"matches" | "new" | "find">(
    matches.length > 0 ? "matches" : "new"
  );
  const unitNames = new Map(units.map(({ id, name }) => [id, name]));

  const submit = (kind: Review) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => review({ kind, formData }));
  };
  const existing = { registration, pending, onSubmit: submit("existing") };

  return (
    <article className="mt-4 grid gap-x-12 computer:grid-cols-2">
      <div>
        <h2 className="mt-0 mb-2 text-2xl">{registration.full_name}</h2>
        <dl className="border-b border-line">
          <Detail label="Group">{GROUP_LABELS[registration.service_group]}</Detail>
          <Detail label="Phone">
            <a
              href={`tel:${registration.phone}`}
              className="-my-2.5 inline-flex min-h-11 items-center"
            >
              {shownPhone(registration.phone)}
            </a>
            {registration.phone_owner === "parent" ? (
              <span className="text-muted"> (parent or guardian)</span>
            ) : null}
          </Detail>
          <Detail label="Gender">
            {registration.gender === "female" ? "Female" : "Male"}
          </Detail>
          {registration.birthday ? (
            <Detail label="Birthday">{formatDate(registration.birthday)}</Detail>
          ) : null}
          {registration.address ? (
            <Detail label="Address">{registration.address}</Detail>
          ) : null}
          {registration.email ? (
            <Detail label="Email">{registration.email}</Detail>
          ) : null}
          <Detail label="Received">
            {formatLagosDateTime(registration.created_at)}
          </Detail>
        </dl>
      </div>

      <div className="mt-6 computer:mt-0">
        {step === "matches" ? (
          <>
            <h2 className="mt-0">Is this the same person?</h2>
            <p className="text-muted">
              {matches.length === 1
                ? "This member looks similar."
                : "These members look similar."}
            </p>
            <ul className="mt-3 border-b border-line">
              {matches.map((member) => (
                <MemberChoice
                  key={member.id}
                  member={member}
                  unit={unitNames.get(member.unit_id)}
                  {...existing}
                />
              ))}
            </ul>
            <button
              type="button"
              className={`mt-4 ${outlined}`}
              onClick={() => setStep("new")}
            >
              No, this is a new person
            </button>
          </>
        ) : step === "new" ? (
          <>
            <h2 className="mt-0">Add as a new person</h2>
            <NewPersonForm
              registration={registration}
              units={units}
              pending={pending}
              onSubmit={submit("new")}
            />
          </>
        ) : (
          <>
            <h2 className="mt-0">Already a member?</h2>
            <FindMember members={members} {...existing} />
          </>
        )}
        {state.status === "error" ? (
          <p role="alert" className="mt-3">
            {state.message}
          </p>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3 border-t border-line pt-4">
          {step === "find" ? (
            <button
              type="button"
              className={outlined}
              onClick={() => setStep(matches.length > 0 ? "matches" : "new")}
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              className={outlined}
              onClick={() => setStep("find")}
            >
              Find a member
            </button>
          )}
          {step === "new" && matches.length > 0 ? (
            <button
              type="button"
              className={outlined}
              onClick={() => setStep("matches")}
            >
              Back to similar members
            </button>
          ) : null}
          <RejectForm
            registration={registration}
            pending={pending}
            onSubmit={submit("reject")}
          />
        </div>
      </div>
    </article>
  );
}

// Shows one registration at a time and moves on by itself after each answer.
export function RegistrationQueue({
  registrations,
  units,
  members,
}: {
  registrations: QueueRegistration[];
  units: Unit[];
  members: MemberOption[];
}) {
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState(0);

  const waiting = registrations.filter(({ id }) => !done.has(id));
  const position = waiting.length > 0 ? skipped % waiting.length : 0;
  const current = waiting[position];

  return (
    <>
      {message ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg bg-blue-tint p-3"
        >
          <Icon name="check" className="size-5 text-blue" />
          {message}
        </p>
      ) : null}
      {current ? (
        <>
          <div className="flex min-h-12 items-center justify-between gap-3">
            <p className="my-0 text-muted">
              {waiting.length === 1
                ? "1 person to check"
                : `${position + 1} of ${waiting.length} people to check`}
            </p>
            {waiting.length > 1 ? (
              <button
                type="button"
                className={outlined}
                onClick={() => {
                  setSkipped(position + 1);
                  setMessage("");
                }}
              >
                Skip for now
              </button>
            ) : null}
          </div>
          <RegistrationReview
            key={current.id}
            registration={current}
            units={units}
            members={members}
            onDone={(text) => {
              setDone((ids) => new Set(ids).add(current.id));
              setSkipped(position);
              setMessage(`${current.full_name}: ${text}`);
              window.scrollTo(0, 0);
            }}
          />
        </>
      ) : (
        <p className="mt-4 text-lg">
          Nobody is waiting. New registrations appear here.
        </p>
      )}
    </>
  );
}
