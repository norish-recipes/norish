import { SignInWall } from "@/features/auth/components/sign-in-wall";
import { readRequestDeviceKind } from "@/lib/request-profile";

import { BaseProviders } from "../providers/base-providers";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <BaseProviders deviceKind={await readRequestDeviceKind()}>
      <div
        className="bg-background relative flex items-center justify-center overflow-hidden p-4 [view-transition-name:auth-screen] lg:pl-[calc(50%+1rem)]"
        style={{ minHeight: "calc(100vh - env(safe-area-inset-top))" }}
      >
        <div aria-hidden className="hero-wash pointer-events-none absolute inset-x-0 top-0 h-160" />
        <SignInWall />
        {children}
      </div>
    </BaseProviders>
  );
}
