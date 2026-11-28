"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Panel from "@/components/Panel/Panel";
import { ActionButton } from "@/components/shared/action-button";
import ConfirmModal, { CancelButton } from "@/components/shared/confirm-modal";
import { ExpirySelect } from "@/components/shared/expiry-select";
import { LinkField, shareLinkAddress } from "@/components/shared/link-field";
import { ListFrame } from "@/components/shared/list-row";
import { Section } from "@/components/shared/section";
import UiSwitch from "@/components/shared/ui-switch";
import { CheckIcon, LinkSlashIcon } from "@heroicons/react/16/solid";
import { Chip } from "@heroui/react";
import { useFormatter, useTranslations } from "next-intl";

import type { HouseholdShareView } from "@norish/shared-react/reader";
import type {
  HouseholdShareDto,
  SharedWhatDto as What,
} from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import {
  householdShareEndCopy,
  householdShareTag,
  householdShareWhat,
  SHARE_SETTINGS,
  SHARE_WORDS,
  shareText,
  useCanShareRecipes,
  useHousehold,
  useHouseholdShareMutations,
  useShareClock,
} from "@norish/shared-react/reader";

/** What the panel shows: the create form, a new invite's link, or one share of either list. */
export type SharePanelOpen =
  | { kind: "create" }
  | { kind: "invite"; url: string; share: HouseholdShareDto }
  | { kind: "given" | "received"; id: string };

/** One line of a panel's list: a label, then its value or a check. */
function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-3 px-4">
      <span className="text-muted flex-1">{label}</span>
      <span className="text-end">{children}</span>
    </li>
  );
}

/** A share's tag: an invite's hours left, or Expired; nothing while it runs. */
export function ShareTagChip({ share }: { share: HouseholdShareView }) {
  const { say } = shareText(useTranslations());
  const tag = householdShareTag(share, useShareClock());

  return tag ? (
    <Chip color={tag.expired ? "warning" : "default"} size="sm" variant="soft">
      {say(tag)}
    </Chip>
  ) : null;
}

function Checked({ label }: { label: string }) {
  return (
    <li className="flex min-h-11 items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <CheckIcon aria-hidden className="text-accent-text size-4.5" />
    </li>
  );
}

/** The two switches for what a share opens; under the Everyone policy recipes stay as stored. */
function WhatSwitches({ what, onChange }: { what: What; onChange: (what: What) => void }) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);
  const canShareRecipes = useCanShareRecipes();

  return (
    <ListFrame>
      <li className="flex min-h-14 items-center gap-3 px-4 py-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span>{t("recipesAndCookbooks")}</span>
          {canShareRecipes ? null : (
            <span className="text-muted text-sm">{t("everyoneSeesRecipes")}</span>
          )}
        </span>
        <UiSwitch
          aria-label={t("recipesAndCookbooks")}
          isDisabled={!canShareRecipes}
          isSelected={what.recipes}
          onValueChange={(recipes) => onChange({ ...what, recipes })}
        />
      </li>
      <li className="flex min-h-14 items-center gap-3 px-4 py-2">
        <span className="flex-1">{tw("what.mealPlan")}</span>
        <UiSwitch
          aria-label={tw("what.mealPlan")}
          isSelected={what.mealPlan}
          onValueChange={(mealPlan) => onChange({ ...what, mealPlan })}
        />
      </li>
    </ListFrame>
  );
}

const sharesSomething = (what: What) => what.recipes || what.mealPlan;

/** Every share sheet: its sections over a footer, `start` on the left and `end` on the right. */
function SheetLayout({
  children,
  start,
  end,
}: {
  children: ReactNode;
  start?: ReactNode;
  end: ReactNode;
}) {
  return (
    <>
      <Panel.Body sections>{children}</Panel.Body>
      <Panel.Footer>
        {start}
        <span className="flex-1" />
        {end}
      </Panel.Footer>
    </>
  );
}

function EndShareButton({ onPress }: { onPress: () => void }) {
  const t = useTranslations(SHARE_SETTINGS);

  return (
    <ActionButton
      action="remove"
      data-testid="household-share-end"
      icon={LinkSlashIcon}
      onPress={onPress}
    >
      {t("endShare")}
    </ActionButton>
  );
}

function DoneButton({ onPress }: { onPress: () => void }) {
  const tActions = useTranslations("common.actions");

  return (
    <ActionButton action="done" onPress={onPress}>
      {tActions("done")}
    </ActionButton>
  );
}

function CreateBody({
  onCreated,
  onCancel,
}: {
  onCreated: (url: string, share: HouseholdShareDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);
  const canShareRecipes = useCanShareRecipes();
  const { createShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: canShareRecipes, mealPlan: true });
  const [expiresIn, setExpiresIn] = useState<ExpiryPolicy>("1month");
  const create = async () => {
    const answer = await createShare({ ...what, expiresIn });

    if (answer) onCreated(shareLinkAddress(answer.url), answer.share);
  };

  return (
    <SheetLayout
      end={
        <ActionButton
          action="create"
          data-testid="household-share-create-invite"
          isDisabled={!sharesSomething(what)}
          isPending={pending.create}
          onPress={() => void create()}
        >
          {t("createInvite")}
        </ActionButton>
      }
      start={<CancelButton onPress={onCancel} />}
    >
      <Section placement="panel" title={t("shareLabel")}>
        <WhatSwitches what={what} onChange={setWhat} />
      </Section>
      <ExpirySelect
        label={t("for")}
        optionLabel={(policy) => tw(`durations.${policy}`)}
        value={expiresIn}
        onChange={setExpiresIn}
      />
    </SheetLayout>
  );
}

/** What an invite shares, for how long, and that its link works once. */
function InviteFacts({ share }: { share: HouseholdShareDto }) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);
  const { say } = shareText(useTranslations());
  const shared = householdShareWhat(share).map(say);

  return (
    <ListFrame>
      <Fact label={t("sharesLabel")}>{shared.join(", ")}</Fact>
      <Fact label={t("for")}>{tw(`durations.${share.expiryPolicy}`)}</Fact>
      <Fact label={t("linkWorks")}>{t("onceFor24Hours")}</Fact>
    </ListFrame>
  );
}

function EndsFact({ share }: { share: HouseholdShareView }) {
  const t = useTranslations(SHARE_SETTINGS);
  const format = useFormatter();

  return (
    <Section placement="panel" title={t("ends")}>
      <div className="bg-default flex min-h-10 items-center gap-2 rounded-full px-3.5">
        <span className="flex-1">
          {share.expiresAt ? format.dateTime(share.expiresAt, { dateStyle: "medium" }) : t("never")}
        </span>
        <ShareTagChip share={share} />
      </div>
    </Section>
  );
}

function ManageBody({
  share,
  onEnd,
  onDone,
}: {
  share: HouseholdShareView;
  onEnd: () => void;
  onDone: () => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);
  const { changeShare, extendShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: share.recipes, mealPlan: share.mealPlan });
  const [extendFor, setExtendFor] = useState<ExpiryPolicy>(share.expiryPolicy);
  const expired = share.status === "expired";
  const changed = what.recipes !== share.recipes || what.mealPlan !== share.mealPlan;
  const save = async () => {
    const went = expired
      ? await extendShare(share, extendFor, what)
      : await changeShare(share, what);

    if (went) onDone();
  };

  return (
    <SheetLayout
      end={
        <>
          <CancelButton onPress={onDone} />
          <ActionButton
            action="save"
            data-testid="household-share-save"
            isDisabled={!sharesSomething(what) || (!expired && !changed)}
            isPending={pending.change || pending.extend}
            onPress={() => void save()}
          >
            {expired ? t("extend") : t("save")}
          </ActionButton>
        </>
      }
      start={<EndShareButton onPress={onEnd} />}
    >
      <Section placement="panel" title={t("sharedLabel")}>
        <WhatSwitches what={what} onChange={setWhat} />
      </Section>
      <EndsFact share={share} />
      {expired ? (
        <ExpirySelect
          label={t("extendFor")}
          optionLabel={(policy) => tw(`durations.${policy}`)}
          value={extendFor}
          onChange={setExtendFor}
        />
      ) : null}
    </SheetLayout>
  );
}

/** A share the reader only looks at: what it opens and when it ends. */
function DetailsBody({
  share,
  side,
  canEnd,
  onEnd,
  onDone,
}: {
  share: HouseholdShareView;
  side: "given" | "received";
  canEnd: boolean;
  onEnd: () => void;
  onDone: () => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const tw = useTranslations(SHARE_WORDS);

  return (
    <SheetLayout
      end={<DoneButton onPress={onDone} />}
      start={canEnd ? <EndShareButton onPress={onEnd} /> : null}
    >
      <Section placement="panel" title={side === "received" ? t("theyShare") : t("sharedLabel")}>
        <ListFrame>
          {share.recipes ? <Checked label={t("recipesAndCookbooks")} /> : null}
          {share.mealPlan ? <Checked label={tw("what.mealPlan")} /> : null}
        </ListFrame>
      </Section>
      <EndsFact share={share} />
    </SheetLayout>
  );
}

/** An invite: its new link while it is shown, else a way to make one. */
function InviteBody({
  share,
  url,
  isAdmin,
  onRenewed,
  onEnd,
  onDone,
}: {
  share: HouseholdShareDto;
  url: string | null;
  isAdmin: boolean;
  onRenewed: (url: string, share: HouseholdShareDto) => void;
  onEnd: () => void;
  onDone: () => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const { renewInvite, pending } = useHouseholdShareMutations();
  const renew = async () => {
    const answer = await renewInvite(share);

    if (answer) onRenewed(shareLinkAddress(answer.url), answer.share);
  };
  const renewable = isAdmin && !url;

  return (
    <SheetLayout
      end={
        renewable ? (
          <ActionButton
            action="share"
            isPending={pending.renew}
            variant="primary"
            onPress={() => void renew()}
          >
            {t("newInviteLink")}
          </ActionButton>
        ) : (
          <DoneButton onPress={onDone} />
        )
      }
      start={renewable ? <EndShareButton onPress={onEnd} /> : null}
    >
      {url ? (
        <LinkField
          data-testid="household-share-invite-url"
          label={t("inviteLink")}
          openable={false}
          url={url}
        />
      ) : null}
      <InviteFacts share={share} />
    </SheetLayout>
  );
}

function EndModal({
  share,
  side,
  isOpen,
  onOpenChange,
  onEnded,
}: {
  share: HouseholdShareView;
  side: "given" | "received";
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onEnded: () => void;
}) {
  const t = useTranslations(`${SHARE_SETTINGS}.endModal`);
  const { say } = shareText(useTranslations());
  const { endShare, pending } = useHouseholdShareMutations();
  const copy = householdShareEndCopy(share, side);

  return (
    <ConfirmModal
      danger
      confirm={
        <ActionButton
          action="remove"
          data-testid="household-share-end-confirm"
          icon={LinkSlashIcon}
          isPending={pending.end}
          variant="danger"
          onPress={async () => {
            if (await endShare(share)) onEnded();
          }}
        >
          {t("confirm")}
        </ActionButton>
      }
      isOpen={isOpen}
      title={say(copy.title)}
      onOpenChange={onOpenChange}
    >
      <p>{say(copy.message)}</p>
    </ConfirmModal>
  );
}

/** Every Household Share sheet on the household page: create, the invite link, a share's own. */
export default function HouseholdSharePanel({
  open,
  given,
  received,
  onOpen,
  onClose,
}: {
  open: SharePanelOpen | null;
  given: HouseholdShareView[];
  received: HouseholdShareView[];
  onOpen: (open: SharePanelOpen) => void;
  onClose: () => void;
}) {
  const t = useTranslations(SHARE_SETTINGS);
  const { isAdmin } = useHousehold();
  const [ending, setEnding] = useState(false);
  const list = open?.kind === "received" ? received : given;
  // A share ended or merged away elsewhere closes its panel.
  const share = open && "id" in open ? list.find((each) => each.id === open.id) : undefined;
  const isOpen = open !== null && (open.kind === "create" || open.kind === "invite" || !!share);
  // The new link lives only in `open`, so closing forgets it.
  const close = () => {
    setEnding(false);
    onClose();
  };
  const side = open?.kind === "received" ? "received" : "given";
  const invite =
    open?.kind === "invite"
      ? { share: open.share, url: open.url }
      : share?.status === "invited"
        ? { share, url: null }
        : null;
  const title =
    open?.kind === "create"
      ? t("newShare")
      : invite
        ? t("inviteLink")
        : (share?.householdName ?? "");
  const since = share?.acceptedAt ? (
    <>
      <span className="text-muted text-sm">{t("since", { date: share.acceptedAt.getTime() })}</span>
      <ShareTagChip share={share} />
    </>
  ) : null;

  return (
    <Panel
      open={isOpen}
      title={title}
      titleAddon={since}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      {open?.kind === "create" ? (
        <CreateBody
          onCancel={close}
          onCreated={(url, created) => onOpen({ kind: "invite", url, share: created })}
        />
      ) : invite ? (
        <InviteBody
          isAdmin={isAdmin}
          share={invite.share}
          url={invite.url}
          onDone={close}
          onEnd={() => setEnding(true)}
          onRenewed={(url, renewed) => onOpen({ kind: "invite", url, share: renewed })}
        />
      ) : share && side === "given" && isAdmin ? (
        <ManageBody
          key={`${share.id}:${share.version}`}
          share={share}
          onDone={close}
          onEnd={() => setEnding(true)}
        />
      ) : share ? (
        <DetailsBody
          canEnd={isAdmin}
          share={share}
          side={side}
          onDone={close}
          onEnd={() => setEnding(true)}
        />
      ) : null}
      {share ? (
        <EndModal
          isOpen={ending}
          share={share}
          side={side}
          onEnded={close}
          onOpenChange={setEnding}
        />
      ) : null}
    </Panel>
  );
}
