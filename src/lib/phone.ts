// +2348031234567 reads as 0803 123 4567 here, the way people write it.
// Numbers from other countries are left as they are.
export function shownPhone(phone: string): string {
  return phone.replace(/^\+234(\d{3})(\d{3})(\d{4})$/, "0$1 $2 $3");
}
