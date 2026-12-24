"use client";

import type { useListening } from "@/features/groceries/hooks/use-listening";
import type { useSpokenLanguage } from "@/features/groceries/hooks/use-spoken-language";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import Panel, { PanelPortal } from "@/components/Panel/Panel";
import { NeedsConnection } from "@/features/groceries/components/needs-connection";
import {
  ExclamationCircleIcon,
  InformationCircleIcon,
  MicrophoneIcon,
  StopIcon,
} from "@heroicons/react/16/solid";
import { Button, Dropdown, Label, Skeleton, Spinner } from "@heroui/react";
import { useTranslations } from "next-intl";

type Listening = ReturnType<typeof useListening>;

/** Each bar's share of the level, so the bars rise as a wave rather than a block. */
const BAR_SHARES = [0.35, 0.6, 0.85, 0.5, 1, 0.7, 0.9, 0.55, 0.3];

/** The button beside an Add field that opens the listening view; offline it is greyed. */
export function SpeakButton({ offline, onPress }: { offline: boolean; onPress: () => void }) {
  const t = useTranslations("groceries.pantry");

  return (
    <Button
      isIconOnly
      aria-label={t("speak")}
      className="size-12 shrink-0 rounded-full"
      data-testid="speak"
      isDisabled={offline}
      variant="secondary"
      onPress={onPress}
    >
      <MicrophoneIcon className="size-5" />
    </Button>
  );
}

/** The parts of a talk that could not be heard or read, as a "to add" list's last rows. */
export function UnreadRows({ listening }: { listening: Listening }) {
  const t = useTranslations("groceries.pantry");
  const tCommon = useTranslations("common.errorPage");

  return listening.phrases.map(({ group, unread }) =>
    unread === null ? null : (
      <li
        key={group}
        className="flex min-h-14 items-center gap-3 py-2 ps-3 pe-2"
        data-testid="unread-part"
      >
        <span className="bg-surface flex size-9 shrink-0 items-center justify-center rounded-full">
          <ExclamationCircleIcon aria-hidden className="text-warning-ink size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t("partUnread")}</span>
          {unread ? <span className="text-muted block text-sm break-words">{unread}</span> : null}
        </span>
        <Button
          className="bg-surface shrink-0 px-3"
          size="sm"
          variant="tertiary"
          onPress={() => listening.tryAgain(group)}
        >
          {tCommon("retry")}
        </Button>
      </li>
    )
  );
}

/** The words said so far, green once they became a food, kept at the newest. */
function Words({ phrases }: { phrases: Listening["phrases"] }) {
  const t = useTranslations("groceries.pantry");
  const boxRef = useRef<HTMLDivElement>(null);
  const said = phrases.filter(({ words, hearing }) => words.length > 0 || hearing);

  useEffect(() => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  });

  if (said.length === 0) return null;

  return (
    <div
      ref={boxRef}
      className="text-muted/70 max-h-36 shrink-0 overflow-y-auto text-xl font-semibold break-words"
      data-testid="heard-words"
    >
      {said.map(({ group, words, hearing, busy }) => (
        <span key={group}>
          {words.map(({ word, used }, at) => (
            <span key={`${at} ${word}`} className={used ? "text-accent-text" : undefined}>
              {word}{" "}
            </span>
          ))}
          {hearing ? (
            <Skeleton className="me-2 inline-block h-4 w-36 rounded-full align-[-1px]" />
          ) : null}
          {busy ? (
            <Spinner
              aria-label={t("processing")}
              className="me-2 inline-flex align-[-2px]"
              data-testid={hearing ? "phrase-transcribing" : "phrase-reading"}
              size="sm"
            />
          ) : null}
        </span>
      ))}
    </div>
  );
}

/** The language spoken, by its code, opening the list to choose another. */
function LanguageButton({
  spoken,
  onChosen,
}: {
  spoken: ReturnType<typeof useSpokenLanguage>;
  onChosen: () => void;
}) {
  const t = useTranslations("common.language");
  const { language, languages, choose } = spoken;
  const name = languages.find(({ code }) => code === language)?.name ?? language;

  return (
    <Dropdown>
      <Button
        isIconOnly
        aria-label={`${t("title")}: ${name}`}
        className="size-12 rounded-full font-semibold"
        data-testid="spoken-language"
        variant="tertiary"
      >
        {language.toUpperCase()}
      </Button>
      <PanelPortal>
        <Dropdown.Popover className="bg-overlay" placement="top">
          <Dropdown.Menu
            aria-label={t("title")}
            selectedKeys={[language]}
            selectionMode="single"
            onAction={(code) => {
              if (code === language) return;
              choose(String(code));
              onChosen();
            }}
          >
            {languages.map(({ code, name: own }) => (
              <Dropdown.Item key={code} id={code} textValue={own}>
                <Dropdown.ItemIndicator />
                <Label lang={code}>{own}</Label>
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </PanelPortal>
    </Dropdown>
  );
}

/** Speaking in an Add panel: the words as heard over the list they fill (`children`), and the
 * button that stops and starts listening. `readPlainly` says a row of it was read without AI. */
export function ListeningView({
  listening,
  spoken,
  offline,
  readPlainly,
  onStart,
  children,
}: {
  listening: Listening;
  spoken: ReturnType<typeof useSpokenLanguage>;
  offline: boolean;
  readPlainly: boolean;
  onStart: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("groceries.pantry");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { phase, levelRef, phrases, noFoods, stop } = listening;
  const on = phase === "listening";
  const note = noFoods ? "noFoods" : readPlainly ? "readPlain" : null;

  // The button pressed to come here went with its view.
  useEffect(() => buttonRef.current?.focus(), []);

  return (
    <>
      <Panel.Body sections data-testid="listening-view">
        <Words phrases={phrases} />
        {children}
        {note ? (
          <p className="text-muted flex gap-2 text-sm" data-testid="listening-note">
            <InformationCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t(note)}
          </p>
        ) : null}
      </Panel.Body>
      <div className="flex shrink-0 flex-col items-center gap-2.5 px-5 pt-2">
        <div ref={levelRef} aria-hidden className="flex h-8 items-center gap-1.5">
          {BAR_SHARES.map((share) => (
            <span
              key={share}
              className={`w-1 rounded-full ${on ? "bg-accent-text" : "bg-muted"}`}
              style={{ height: on ? `calc(6px + 26px * var(--level, 0) * ${share})` : 4 }}
            />
          ))}
        </div>
        <div className="flex items-center gap-7">
          <LanguageButton spoken={spoken} onChosen={listening.languageChosen} />
          <Button
            ref={buttonRef}
            isIconOnly
            aria-label={t(on ? "stopListening" : "speak")}
            className={`size-18 rounded-full ${
              on ? "bg-foreground text-background ring-default ring-6 ring-inset" : ""
            }`}
            data-phase={phase}
            data-testid="listen-button"
            isDisabled={phase === "asking" || (offline && !on)}
            variant="tertiary"
            onPress={on ? stop : onStart}
          >
            {on ? <StopIcon className="size-8" /> : <MicrophoneIcon className="size-7" />}
          </Button>
          {/* As wide as the language button, so the mic stays in the middle. */}
          <span className="size-12" />
        </div>
        <div className="flex min-h-5 items-center text-center" data-testid="listening-status">
          {offline ? (
            <NeedsConnection>{t("speakNeedsConnection")}</NeedsConnection>
          ) : (
            <p className="text-muted text-sm">
              {phase === "asking"
                ? null
                : t(
                    {
                      listening: "listening",
                      stopped: "talkAgain",
                      refused: "micRefused",
                      unavailable: "micUnavailable",
                    }[phase]
                  )}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
