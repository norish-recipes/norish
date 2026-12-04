import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

export default async function InviteLayout({ children }: { children: React.ReactNode }) {
  // The root layout leaves the settings messages out; an invite speaks the household's words.
  return <NextIntlClientProvider messages={await getMessages()}>{children}</NextIntlClientProvider>;
}
