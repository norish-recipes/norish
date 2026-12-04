import { ScrollEffects } from "@/components/scroll-effects";
import { Features } from "@/components/sections/features";
import { Hero } from "@/components/sections/hero";
import { IPhone } from "@/components/sections/iphone";
import { Nora } from "@/components/sections/nora";
import { SelfHost } from "@/components/sections/self-host";
import { Sources } from "@/components/sections/sources";
import { SiteHeader } from "@/components/site-header";

export default function HomePage() {
  return (
    <>
      <ScrollEffects />
      <SiteHeader />
      <main id="top">
        <Hero />
        <Sources />
        <Features />
        <IPhone />
        <Nora />
        <SelfHost />
      </main>
    </>
  );
}
