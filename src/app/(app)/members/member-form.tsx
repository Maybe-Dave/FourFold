"use client";

import { startTransition, useActionState, useState } from "react";
import type { Tables } from "@/lib/supabase/database.types";
import { saveMemberAction, type MemberActionState } from "./actions";

type Member = Tables<"members">;
type MemberValues = {
  fullName: string;
  phone: string;
  phoneOwner: string;
  gender: string;
  birthday: string;
  address: string;
  email: string;
  unitId: string;
  status: string;
  inactiveReason: string;
  firstVisitOn: string;
  becameMemberOn: string;
};

const initialActionState: MemberActionState = { status: "idle", message: "" };

export function MemberForm({
  member,
  units,
}: {
  member: Member | null;
  units: Array<{ id: string; name: string }>;
}) {
  const [state, formAction, pending] = useActionState(
    saveMemberAction,
    initialActionState
  );
  const [values, setValues] = useState<MemberValues>({
    fullName: member?.full_name ?? "",
    phone: member?.phone ?? "",
    phoneOwner: member?.phone_owner ?? "self",
    gender: member?.gender ?? "",
    birthday: member?.birthday ?? "",
    address: member?.address ?? "",
    email: member?.email ?? "",
    unitId: member?.unit_id ?? "",
    status: member?.status ?? "first_timer",
    inactiveReason: member?.inactive_reason ?? "",
    firstVisitOn: member?.first_visit_on ?? "",
    becameMemberOn: member?.became_member_on ?? "",
  });

  return (
    <form
      className="computer:max-w-[46rem]! computer:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      {member ? (
        <input type="hidden" name="member_id" value={member.id} />
      ) : null}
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
          onChange={(event) => setValues({ ...values, gender: event.target.value })}
          required
        >
          <option value="" disabled>
            Choose one
          </option>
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
      <label className="computer:col-span-2">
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
          onChange={(event) => setValues({ ...values, email: event.target.value })}
        />
      </label>
      <label>
        Unit
        <select
          name="unit_id"
          value={values.unitId}
          onChange={(event) => setValues({ ...values, unitId: event.target.value })}
          required
        >
          <option value="" disabled>
            Choose a unit
          </option>
          {units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Status
        <select
          name="status"
          value={values.status}
          onChange={(event) => setValues({ ...values, status: event.target.value })}
        >
          <option value="first_timer">First timer</option>
          <option value="member">Member</option>
          <option value="inactive">Inactive</option>
        </select>
      </label>
      <label>
        Reason if inactive
        <select
          name="inactive_reason"
          value={values.inactiveReason}
          onChange={(event) =>
            setValues({ ...values, inactiveReason: event.target.value })
          }
        >
          <option value="">None</option>
          <option value="moved_away">Moved away</option>
          <option value="passed_away">Passed away</option>
          <option value="other">Other</option>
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
      <label>
        Became a member
        <input
          name="became_member_on"
          type="date"
          value={values.becameMemberOn}
          onChange={(event) =>
            setValues({ ...values, becameMemberOn: event.target.value })
          }
        />
      </label>
      {state.status === "error" ? (
        <p role="alert" className="computer:col-span-2">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full computer:col-span-2 computer:w-auto"
      >
        {pending ? "Saving..." : member ? "Save changes" : "Add person"}
      </button>
    </form>
  );
}
