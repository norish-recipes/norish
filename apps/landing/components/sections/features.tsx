import type { ReactNode } from "react";

import type { ShotName } from "../shot";
import { Shot } from "../shot";

function Title({ children, accent }: { children?: ReactNode; accent: string }) {
  return (
    <h3 className="text-[1.75rem] leading-[1.1] font-semibold tracking-[-0.022em] sm:text-[2rem]">
      {children ? <>{children} </> : null}
      <span className="text-accent-text">{accent}</span>
    </h3>
  );
}

function Phone({ base, alt, className }: { base: ShotName; alt: string; className: string }) {
  return <Shot alt={alt} base={base} className={`phone ${className}`} sizes="18rem" />;
}

/** A bento of what the household does with it, each tile wearing one of the app's own hues. */
export function Features() {
  return (
    <section className="mx-auto max-w-6xl scroll-mt-24 px-4 py-24 sm:px-10" id="features">
      <div className="bento">
        <article className="reveal tile tile-plan tint-orange sm:flex-row sm:gap-8">
          <div className="flex flex-1 flex-col gap-3 pt-2">
            <Title accent="the week">Plan</Title>
            <p className="max-w-[30ch] text-[1.0625rem]">
              Your meals for the week on one calendar, with optional CalDAV sync.
            </p>
          </div>
          <Phone
            alt="The meal calendar on a phone"
            base="calendar-mobile"
            className="phone-crop mx-auto mt-4 w-[min(80%,17.5rem)] self-start sm:w-[min(44%,17.5rem)]"
          />
        </article>

        <article className="reveal tile tile-groceries tint-blue pb-8 [--delay:120ms]">
          <Title accent="groceries">Do the</Title>
          <p className="text-[1.0625rem]">
            Your groceries sorted by store and aisle, with prices from the store.
          </p>
          <Phone
            alt="The grocery list on a phone, with prices per line"
            base="groceries-mobile-down"
            className="mx-auto my-auto w-full max-w-75"
          />
        </article>

        <article className="reveal tile tile-pantry tint-green">
          <Title accent="your pantry">Track</Title>
          <p>Your pantry items are excluded from the groceries.</p>
          <Phone
            alt="The pantry on a phone"
            base="pantry-mobile"
            className="phone-crop mx-auto mt-5 w-[78%] max-w-72"
          />
        </article>

        <article className="reveal tile tile-cooking tint-red [--delay:120ms]">
          <Title accent="step by step">Cook</Title>
          <p>Focus on what matters. Your screen stays awake.</p>
          <Phone
            alt="Cooking mode on a phone, one step at a time"
            base="cooking-mobile"
            className="phone-crop mx-auto mt-5 w-[78%] max-w-72"
          />
        </article>

        <article className="reveal tile tile-recipe bg-surface ring-border pb-8 ring-1 ring-inset md:flex-row md:items-center md:gap-10">
          <div className="flex flex-col gap-3 md:w-80 md:shrink-0">
            <Title accent="cook">Read, scale,</Title>
            <p className="text-[1.0625rem]">
              A recipe page that is functional and pleasing to the eye.
            </p>
          </div>
          {/* On a phone the capture is cropped in, so the recipe reads larger. */}
          <div className="ring-border mt-4 overflow-hidden rounded-[1.25rem] ring-1 md:mt-0 md:contents">
            <Shot
              alt="A Greek Yogurt Naan recipe scaled to 16 servings, with nutrition worked out from the ingredients"
              base="recipe-web"
              className="ring-border -ml-[10%] h-auto w-[145%] max-w-none min-w-0 md:ml-0 md:w-full md:max-w-full md:rounded-[1.25rem] md:ring-1"
              sizes="(min-width: 72rem) 44rem, 90vw"
            />
          </div>
        </article>
      </div>
    </section>
  );
}
