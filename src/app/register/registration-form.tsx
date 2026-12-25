"use client";

import { startTransition, useActionState, useState } from "react";
import type { RegistrationActionState } from "./actions";

const initialState: RegistrationActionState = { status: "idle", message: "" };

type RegistrationAction = (
  state: RegistrationActionState,
  formData: FormData
) => Promise<RegistrationActionState>;

type RegistrationFormValues = {
  fullName: string;
  phone: string;
  gender: string;
  birthday: string;
  address: string;
  email: string;
  consent: boolean;
};

export function RegistrationForm({
  action,
  submissionId,
  phoneLabel,
  anotherHref,
}: {
  action: RegistrationAction;
  submissionId: string;
  phoneLabel: string;
  anotherHref: string;
}) {
  const [state, formAction, pending] = useActionState(
    action,
    initialState
  );
  const [stableSubmissionId] = useState(submissionId);
  const [values, setValues] = useState<RegistrationFormValues>({
    fullName: "",
    phone: "",
    gender: "",
    birthday: "",
    address: "",
    email: "",
    consent: false,
  });

  if (state.status === "success") {
    return (
      <section>
        <p>{state.message}</p>
        <a href={anotherHref}>Register another person</a>
      </section>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="submission_id" value={stableSubmissionId} />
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
        {phoneLabel}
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
        Gender
        <select
          name="gender"
          required
          value={values.gender}
          onChange={(event) =>
            setValues({ ...values, gender: event.target.value })
          }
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
        I agree that FourFold may use these details to contact me about church
        activities.
        <input
          type="checkbox"
          name="consent"
          value="yes"
          checked={values.consent}
          onChange={(event) =>
            setValues({ ...values, consent: event.target.checked })
          }
          required
        />
      </label>
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px" }}>
        <label>
          Leave this field empty
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {state.status === "error" ? <p role="alert">{state.message}</p> : null}
      <button type="submit" disabled={pending}>
        {pending ? "Sending..." : "Send registration"}
      </button>
    </form>
  );
}
