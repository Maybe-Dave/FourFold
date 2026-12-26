"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChoiceButtons } from "@/components/choice-buttons";
import { Icon } from "@/components/icons";
import {
  validateRegistrationForm,
  type RegistrationField,
  type RegistrationGroup,
} from "@/lib/registration";
import type { RegistrationActionState } from "./actions";

const initialState: RegistrationActionState = { status: "idle", message: "" };

const OFFLINE_MESSAGE =
  "It could not be sent. Check your internet and press Send again. Your answers are still here.";

const GROUPS = {
  adults: {
    label: "Adult",
    name: "Full name",
    phone: "Phone number",
  },
  teens: {
    label: "Teen",
    name: "Teenager’s full name",
    phone: "Parent or guardian phone number",
  },
  children: {
    label: "Child",
    name: "Child’s full name",
    phone: "Parent or guardian phone number",
  },
} satisfies Record<RegistrationGroup, unknown>;

const GROUP_OPTIONS = (Object.keys(GROUPS) as RegistrationGroup[]).map(
  (value) => ({ value, label: GROUPS[value].label })
);

const HIDDEN = {
  position: "absolute",
  left: "-10000px",
  width: "1px",
  height: "1px",
  overflow: "hidden",
} as const;

const BIRTHDAY_BOXES = [
  { key: "day", label: "Day", length: 2, autoComplete: "bday-day" },
  { key: "month", label: "Month", length: 2, autoComplete: "bday-month" },
  { key: "year", label: "Year", length: 4, autoComplete: "bday-year" },
] as const;

const EMPTY = {
  fullName: "",
  phone: "",
  gender: "",
  day: "",
  month: "",
  year: "",
  address: "",
  email: "",
  consent: false,
};

type RegistrationAction = (
  state: RegistrationActionState,
  formData: FormData
) => Promise<RegistrationActionState>;

const Optional = () => (
  <span className="font-normal text-muted"> (optional)</span>
);

export function RegistrationForm({
  actions,
  initialGroup,
  submissionId,
  anotherHref,
}: {
  actions: Record<RegistrationGroup, RegistrationAction>;
  initialGroup?: RegistrationGroup;
  submissionId: string;
  anotherHref: string;
}) {
  const [group, setGroup] = useState(initialGroup);
  const [state, formAction, pending] = useActionState(
    async (
      previous: RegistrationActionState,
      formData: FormData
    ): Promise<RegistrationActionState> => {
      if (!group) return previous;
      // The same check runs again on the server. Here it answers at once.
      const checked = validateRegistrationForm(formData, group);
      if (checked.kind === "invalid") {
        return {
          status: "error",
          message: checked.message,
          field: checked.field,
        };
      }
      try {
        return await actions[group](previous, formData);
      } catch {
        return { status: "error", message: OFFLINE_MESSAGE };
      }
    },
    initialState
  );
  const [stableSubmissionId] = useState(submissionId);
  const [values, setValues] = useState(EMPTY);
  // Hides a box's message as soon as that box is changed.
  const [corrected, setCorrected] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // Only this person's own details may come from their phone's autofill.
  const own = group === "adults";

  function set(change: Partial<typeof EMPTY>) {
    setValues((current) => ({ ...current, ...change }));
  }

  useEffect(() => {
    if (state.status === "success") window.scrollTo(0, 0);
    if (state.status !== "error" || !state.field) return;
    form.current
      ?.querySelector<HTMLElement>(`[data-field="${state.field}"] :is(input:not([type=hidden]), textarea)`)
      ?.focus();
  }, [state]);

  if (state.status === "success") {
    return (
      <section>
        <span className="grid size-14 place-items-center rounded-full bg-blue text-on-blue">
          <Icon name="check" className="size-8" />
        </span>
        <p role="status" className="mt-4 text-xl font-bold!">
          {state.message}
        </p>
        <a
          href={anotherHref}
          className="mt-5 inline-flex min-h-12 items-center rounded-lg border border-control px-5 font-semibold text-ink no-underline"
        >
          Register another person
        </a>
      </section>
    );
  }

  const field =
    state.status === "error" && !corrected ? state.field : undefined;
  const errorId = (name: RegistrationField) =>
    field === name ? `${name}-error` : undefined;
  // What a box needs to be tied to the message under it.
  const problem = (name: RegistrationField) => ({
    "aria-invalid": field === name || undefined,
    "aria-describedby": errorId(name),
    className: field === name ? "border-red!" : undefined,
  });
  const row = (name: RegistrationField, children: ReactNode) => (
    <div
      data-field={name}
      className="w-full"
      onChange={() => {
        if (field === name) setCorrected(true);
      }}
    >
      {children}
      {field === name ? (
        <p role="alert" id={errorId(name)} className="mt-2">
          {state.message}
        </p>
      ) : null}
    </div>
  );

  // Empty when nothing was typed. A half-filled birthday stays invalid.
  const birthday =
    values.day || values.month || values.year
      ? [
          values.year.padStart(4, "0"),
          values.month.padStart(2, "0"),
          values.day.padStart(2, "0"),
        ].join("-")
      : "";

  return (
    <form
      ref={form}
      noValidate
      className="mt-0 max-w-none gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setCorrected(false);
        startTransition(() => formAction(formData));
      }}
    >
      <input type="hidden" name="submission_id" value={stableSubmissionId} />
      <input type="hidden" name="birthday" value={birthday} />
      <ChoiceButtons
        legend="Who is registering?"
        name="group"
        options={GROUP_OPTIONS}
        value={group ?? ""}
        onChange={(value) => {
          setGroup(value as RegistrationGroup);
          setCorrected(true);
        }}
      />
      {/* The questions depend on the answer, so nothing can be sent without it. */}
      {group ? (
        <>
          {row(
            "full_name",
            <label>
              {GROUPS[group].name}
              <input
                name="full_name"
                maxLength={160}
                autoComplete={own ? "name" : "off"}
                autoCapitalize="words"
                value={values.fullName}
                onChange={(event) => set({ fullName: event.target.value })}
                required
                {...problem("full_name")}
              />
            </label>
          )}
          {row(
            "phone",
            <label>
              {GROUPS[group].phone}
              <input
                name="phone"
                type="tel"
                maxLength={30}
                autoComplete="tel"
                value={values.phone}
                onChange={(event) => set({ phone: event.target.value })}
                required
                {...problem("phone")}
              />
            </label>
          )}
          {row(
            "gender",
            <ChoiceButtons
              legend="Gender"
              name="gender"
              options={[
                { value: "female", label: "Female" },
                { value: "male", label: "Male" },
              ]}
              value={values.gender}
              onChange={(gender) => set({ gender })}
              errorId={errorId("gender")}
            />
          )}
          {row(
            "birthday",
            <fieldset aria-describedby={errorId("birthday")}>
              <legend>
                Birthday
                <Optional />
              </legend>
              <div className="mt-1.5 grid grid-cols-[1fr_1fr_1.5fr] gap-3">
                {BIRTHDAY_BOXES.map(({ key, label, length, autoComplete }) => (
                  <label key={key} className="text-sm font-normal">
                    {label}
                    <input
                      inputMode="numeric"
                      maxLength={length}
                      autoComplete={own ? autoComplete : "off"}
                      value={values[key]}
                      onChange={(event) =>
                        set({ [key]: event.target.value.replace(/\D/g, "") })
                      }
                      className={field === "birthday" ? "border-red!" : undefined}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {row(
            "address",
            <label>
              <span>
                Address
                <Optional />
              </span>
              <textarea
                name="address"
                rows={2}
                maxLength={500}
                autoComplete="street-address"
                value={values.address}
                onChange={(event) => set({ address: event.target.value })}
                {...problem("address")}
              />
            </label>
          )}
          {row(
            "email",
            <label>
              <span>
                Email
                <Optional />
              </span>
              <input
                name="email"
                type="email"
                maxLength={254}
                autoComplete="email"
                value={values.email}
                onChange={(event) => set({ email: event.target.value })}
                {...problem("email")}
              />
            </label>
          )}
          {row(
            "consent",
            <label className="py-1">
              <input
                type="checkbox"
                name="consent"
                value="yes"
                checked={values.consent}
                onChange={(event) => set({ consent: event.target.checked })}
                required
                aria-invalid={field === "consent" || undefined}
                aria-describedby={errorId("consent")}
              />
              <span>
                I agree that FourFold may use these details to contact me about
                church activities.
              </span>
            </label>
          )}
          {/* A trap for form-filling robots. The position is written here
              and not as a class, so it stays off screen even if the styles
              have not loaded. */}
          <div aria-hidden="true" style={HIDDEN}>
            <label>
              Leave this field empty
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          {state.status === "error" && !state.field ? (
            <p role="alert">{state.message}</p>
          ) : null}
          <button type="submit" disabled={pending} className="w-full">
            {pending ? "Sending..." : "Send registration"}
          </button>
        </>
      ) : null}
    </form>
  );
}
