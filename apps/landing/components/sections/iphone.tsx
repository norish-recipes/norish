import type { CSSProperties } from "react";
import { asset } from "@/lib/assets";
import { links } from "@/lib/css-tokens";
import { DevicePhoneMobileIcon } from "@heroicons/react/24/outline";

import { button } from "../button";
import { Shot } from "../shot";

const steps = [
  "Install TestFlight from the App Store",
  "Open the invite on your iPhone",
  "Enter your Norish server address and sign in",
];

/** The iPhone beta: how to join it on TestFlight. */
export function IPhone() {
  return (
    <section
      className="mx-auto flex max-w-6xl scroll-mt-24 flex-wrap items-center gap-16 px-4 pb-28 sm:px-10"
      id="iphone"
    >
      <div className="reveal reveal-left tint-green flex h-[37.5rem] min-w-0 flex-1 basis-[22rem] items-end justify-center overflow-hidden rounded-[2rem]">
        <Shot
          alt="The Norish iPhone app on the Steak Bowls recipe"
          base="recipe-mobile"
          className="phone h-[32.5rem] w-[18.75rem] rounded-b-none border-b-0 object-cover object-top"
          sizes="19rem"
        />
      </div>

      <div className="reveal flex min-w-0 flex-1 basis-[26rem] flex-col gap-5">
        <h2 className="text-[clamp(2.5rem,5vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.022em]">
          Norish on <span className="text-accent-text">your iPhone.</span>
        </h2>
        <p className="text-muted max-w-[40ch] text-lg text-pretty">
          The iPhone app is in beta. Join on TestFlight.
        </p>
        <ol className="mt-2 flex flex-col gap-3.5">
          {steps.map((step, index) => (
            <li
              key={step}
              className="reveal reveal-pop flex items-center gap-3.5 text-[1.0625rem]"
              style={{ "--delay": `${index * 90}ms` } as CSSProperties}
            >
              <span className="bg-accent text-accent-foreground grid size-8 shrink-0 place-items-center rounded-full text-[0.9375rem] font-semibold">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap items-center gap-6">
          {/* Phones and tablets get the full-width button; a computer gets the QR code. */}
          <a
            className={`${button.primary} w-full not-pointer-coarse:hidden`}
            href={links.testflight}
          >
            <DevicePhoneMobileIcon />
            Join the beta
          </a>
          <div className="bg-surface ring-border flex items-center gap-3.5 rounded-[1.25rem] py-2.5 pr-4.5 pl-2.5 ring-1 pointer-coarse:hidden">
            <img
              alt="QR code for the TestFlight invite"
              className="size-21 rounded-xl bg-white p-1.5"
              height={84}
              src={asset("/testflight-qr.svg")}
              width={84}
            />
            <span className="flex flex-col gap-0.5">
              <strong className="text-[0.9375rem] font-semibold">TestFlight invite</strong>
              <span className="text-muted text-sm">Scan with your iPhone camera</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
