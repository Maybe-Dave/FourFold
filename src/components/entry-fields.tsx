"use client";

import { useId, useState, type ComponentProps } from "react";
import { Icon, type IconName } from "./icons";

type InputProps = Omit<ComponentProps<"input">, "id" | "className">;

function FieldIcon({ name }: { name: IconName }) {
  return (
    <Icon
      name={name}
      className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
    />
  );
}

export function EmailField() {
  const id = useId();
  return (
    <div className="grid w-full gap-1.5">
      <label htmlFor={id}>Email</label>
      <div className="relative">
        <FieldIcon name="mail" />
        <input
          id={id}
          name="email"
          type="email"
          autoComplete="email"
          required
          className="pl-11!"
        />
      </div>
    </div>
  );
}

export function PasswordField({
  label,
  ...input
}: InputProps & { label: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="grid w-full gap-1.5">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <FieldIcon name="lock" />
        <input
          {...input}
          id={id}
          type={shown ? "text" : "password"}
          required
          className="px-11!"
        />
        <button
          type="button"
          aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center border-0 bg-transparent p-0 text-muted shadow-none!"
        >
          <Icon name={shown ? "hide" : "show"} className="size-5" />
        </button>
      </div>
    </div>
  );
}
