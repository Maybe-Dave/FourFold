"use client";

import { startTransition, useActionState, useState } from "react";
import type { Enums } from "@/lib/supabase/database.types";
import { formatLagosDateTime, lagosDate } from "@/lib/dates";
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

type NewPersonValues = {
  fullName: string;
  phone: string;
  phoneOwner: string;
  gender: string;
  birthday: string;
  address: string;
  email: string;
  unitId: string;
  firstVisitOn: string;
};

const initialActionState: RegistrationReviewState = {
  status: "idle",
  message: "",
};

function unitsForRegistration(
  registration: QueueRegistration,
  units: Unit[]
): Unit[] {
  return units.filter((unit) => {
    if (unit.service_group !== registration.service_group) return false;
    if (registration.service_group === "adults") {
      return ["Youth", "Men", "Women"].includes(unit.name);
    }
    return registration.service_group === "teens"
      ? unit.name === "Teenagers"
      : unit.name === "Children";
  });
}

function NewPersonForm({
  registration,
  units,
}: {
  registration: QueueRegistration;
  units: Unit[];
}) {
  const [state, formAction, pending] = useActionState(
    confirmRegistrationNewAction,
    initialActionState
  );
  const [values, setValues] = useState<NewPersonValues>({
    fullName: registration.full_name,
    phone: registration.phone,
    phoneOwner: registration.phone_owner,
    gender: registration.gender,
    birthday: registration.birthday ?? "",
    address: registration.address ?? "",
    email: registration.email ?? "",
    unitId: registration.unit_id ?? "",
    firstVisitOn:
      registration.first_visit_on ?? lagosDate(registration.created_at),
  });
  const availableUnits = unitsForRegistration(registration, units);

  if (state.status === "success") {
    return <p role="status">{state.message}</p>;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="registration_id" value={registration.id} />
      <h3>Confirm as a new person</h3>
      <label>
        Full name
        <input
          name="full_name"
          maxLength={160}
          value={values.fullName}
          onChange={(event) =>
            setValues({ ...values, fullName: event.target.value })
          }
          required
        />
      </label>
      <label>
        Phone
        <input
          name="phone"
          type="tel"
          maxLength={30}
          value={values.phone}
          onChange={(event) =>
            setValues({ ...values, phone: event.target.value })
          }
          required
        />
      </label>
      <label>
        Phone owner
        <select
          name="phone_owner"
          value={values.phoneOwner}
          onChange={(event) =>
            setValues({ ...values, phoneOwner: event.target.value })
          }
        >
          <option value="self">Self</option>
          <option value="parent">Parent or guardian</option>
        </select>
      </label>
      <label>
        Gender
        <select
          name="gender"
          value={values.gender}
          onChange={(event) =>
            setValues({ ...values, gender: event.target.value })
          }
        >
          <option value="female">Female</option>
          <option value="male">Male</option>
        </select>
      </label>
      <label>
        Birthday
        <input
          name="birthday"
          type="date"
          value={values.birthday}
          onChange={(event) =>
            setValues({ ...values, birthday: event.target.value })
          }
        />
      </label>
      <label>
        Address
        <textarea
          name="address"
          maxLength={500}
          value={values.address}
          onChange={(event) =>
            setValues({ ...values, address: event.target.value })
          }
        />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          maxLength={254}
          value={values.email}
          onChange={(event) =>
            setValues({ ...values, email: event.target.value })
          }
        />
      </label>
      <label>
        Unit
        <select
          name="unit_id"
          required
          value={values.unitId}
          onChange={(event) =>
            setValues({ ...values, unitId: event.target.value })
          }
        >
          <option value="" disabled>
            Choose a unit
          </option>
          {availableUnits.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        First visit
        <input
          name="first_visit_on"
          type="date"
          value={values.firstVisitOn}
          onChange={(event) =>
            setValues({ ...values, firstVisitOn: event.target.value })
          }
        />
      </label>
      <p>Change this if they first came on another day.</p>
      {state.status === "error" ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Confirm as new person"}
      </button>
    </form>
  );
}

function ExistingMemberForm({
  registration,
  members,
}: {
  registration: QueueRegistration;
  members: MemberOption[];
}) {
  const [state, formAction, pending] = useActionState(
    confirmRegistrationExistingAction,
    initialActionState
  );
  const [memberId, setMemberId] = useState("");

  if (state.status === "success") {
    return <p role="status">{state.message}</p>;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="registration_id" value={registration.id} />
      <h3>Same person as an existing member</h3>
      <label>
        Member
        <select
          name="member_id"
          required
          value={memberId}
          onChange={(event) => setMemberId(event.target.value)}
        >
          <option value="" disabled>
            Choose a member
          </option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.full_name} — {member.phone}
              {member.status === "inactive" ? " (inactive)" : ""}
            </option>
          ))}
        </select>
      </label>
      {state.status === "error" ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Link to existing member"}
      </button>
    </form>
  );
}

function RejectForm({ registrationId }: { registrationId: string }) {
  const [state, formAction, pending] = useActionState(
    rejectRegistrationAction,
    initialActionState
  );

  if (state.status === "success") {
    return <p role="status">{state.message}</p>;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="registration_id" value={registrationId} />
      {state.status === "error" ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Reject registration"}
      </button>
    </form>
  );
}

export function RegistrationQueue({
  registrations,
  units,
  members,
}: {
  registrations: QueueRegistration[];
  units: Unit[];
  members: MemberOption[];
}) {
  return (
    <>
      {registrations.map((registration) => (
        <article key={registration.id}>
          <h2>{registration.full_name}</h2>
          <p>Phone: {registration.phone}</p>
          <p>Group: {registration.service_group}</p>
          <p>Received: {formatLagosDateTime(registration.created_at)} (Africa/Lagos)</p>
          <h3>Likely matches</h3>
          {registration.likely_matches.length === 0 ? (
            <p>No likely matches.</p>
          ) : (
            <ul>
              {registration.likely_matches.map((candidate) => (
                <li key={candidate.id}>
                  {candidate.full_name} — {candidate.phone} ({candidate.status})
                </li>
              ))}
            </ul>
          )}

          <NewPersonForm registration={registration} units={units} />
          <ExistingMemberForm registration={registration} members={members} />
          <RejectForm registrationId={registration.id} />
        </article>
      ))}
    </>
  );
}
