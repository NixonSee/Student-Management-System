export type Contact = { phoneNumber: string; address: string };

export function readContact(form: FormData): Contact {
  function read(key: keyof Contact) {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  }
  return { phoneNumber: read("phoneNumber"), address: read("address") };
}

export function contactError({ phoneNumber, address }: Contact) {
  if (phoneNumber && (phoneNumber.length > 500 || !/^\+?[\d ().-]+$/.test(phoneNumber) || !/\d/.test(phoneNumber))) {
    return "Enter a phone number using digits, spaces, brackets, hyphens or a leading +.";
  }
  if (address.length > 500) return "Use at most 500 characters for the address.";
  return "";
}
