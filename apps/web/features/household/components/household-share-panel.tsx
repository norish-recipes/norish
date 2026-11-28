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
import type { HouseholdShareDto } from "@norish/shared/contracts/dto/household-shares";
import type { ExpiryPolicy } from "@norish/shared/lib/expiry-policies";
import {
  useCanShareRecipes,
  useHousehold,
  useHouseholdShareMutations,
} from "@norish/shared-react/reader";

/** What the panel shows: the create form, a new invite's link, or one share of either list. */
export type SharePanelOpen =
  | { kind: "create" }
  | { kind: "invite"; url: string; share: HouseholdShareDto }
  | { kind: "given" | "received"; id: string };

type What = { recipes: boolean; mealPlan: boolean };

/** One line of a panel's list: a label, then its value or a check. */
function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <li className="flex min-h-11 items-center gap-3 px-4">
      <span className="text-muted flex-1">{label}</span>
      <span className="text-end">{children}</span>
    </li>
  );
}

function Checked({ label }: { label: string }) {
  return (
    <li className="flex min-h-11 items-center gap-3 px-4">
      <span className="flex-1">{label}</span>
      <CheckIcon aria-hidden className="text-accent-text size-4.5" />
    </li>
  );
}

/** The two switches for what a share opens; recipes are off and fixed under the Everyone policy. */
function WhatSwitches({ what, onChange }: { what: What; onChange: (what: What) => void }) {
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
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
          isSelected={what.recipes && canShareRecipes}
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

function CreateBody({
  onCreated,
  onCancel,
}: {
  onCreated: (url: string, share: HouseholdShareDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
  const canShareRecipes = useCanShareRecipes();
  const { createShare, pending } = useHouseholdShareMutations();
  const [what, setWhat] = useState<What>({ recipes: canShareRecipes, mealPlan: true });
  const [expiresIn, setExpiresIn] = useState<ExpiryPolicy>("1month");
  const sent = { recipes: what.recipes && canShareRecipes, mealPlan: what.mealPlan };
  const create = async () => {
    const answer = await createShare({ ...sent, expiresIn });

    if (answer) onCreated(shareLinkAddress(answer.url), answer.share);
  };

  return (
    <>
      <Panel.Body sections>
        <Section placement="panel" title={t("shareLabel")}>
          <WhatSwitches what={what} onChange={setWhat} />
        </Section>
        <ExpirySelect
          label={t("for")}
          optionLabel={(policy) => tw(`durations.${policy}`)}
          value={expiresIn}
          onChange={setExpiresIn}
        />
      </Panel.Body>
      <Panel.Footer>
        <CancelButton onPress={onCancel} />
        <span className="flex-1" />
        <ActionButton
          action="create"
          data-testid="household-share-create-invite"
          isDisabled={!sharesSomething(sent)}
          isPending={pending.create}
          onPress={() => void create()}
        >
          {t("createInvite")}
        </ActionButton>
      </Panel.Footer>
    </>
  );
}

/** What an invite shares, for how long, and that its link works once. */
function InviteFacts({ share }: { share: HouseholdShareDto }) {
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
  const shared = [
    ...(share.recipes ? [tw("what.recipes")] : []),
    ...(share.mealPlan ? [tw("what.mealPlan")] : []),
  ];

  return (
    <ListFrame>
      <Fact label={t("sharesLabel")}>{shared.join(", ")}</Fact>
      <Fact label={t("for")}>{tw(`durations.${share.expiryPolicy}`)}</Fact>
      <Fact label={t("linkWorks")}>{t("onceFor24Hours")}</Fact>
    </ListFrame>
  );
}

function EndsFact({ share }: { share: HouseholdShareView }) {
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
  const format = useFormatter();

  return (
    <Section placement="panel" title={t("ends")}>
      <div className="bg-default flex min-h-10 items-center gap-2 rounded-full px-3.5">
        <span className="flex-1">
          {share.expiresAt ? format.dateTime(share.expiresAt, { dateStyle: "medium" }) : t("never")}
        </span>
        {share.status === "expired" ? (
          <Chip color="warning" size="sm" variant="soft">
            {tw("expired")}
          </Chip>
        ) : null}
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
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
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
    <>
      <Panel.Body sections>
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
      </Panel.Body>
      <Panel.Footer>
        <ActionButton action="remove" icon={LinkSlashIcon} onPress={onEnd}>
          {t("endShare")}
        </ActionButton>
        <span className="flex-1" />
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
      </Panel.Footer>
    </>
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
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
  const tActions = useTranslations("common.actions");

  return (
    <>
      <Panel.Body sections>
        <Section placement="panel" title={side === "received" ? t("theyShare") : t("sharedLabel")}>
          <ListFrame>
            {share.recipes ? <Checked label={t("recipesAndCookbooks")} /> : null}
            {share.mealPlan ? <Checked label={tw("what.mealPlan")} /> : null}
          </ListFrame>
        </Section>
        <EndsFact share={share} />
      </Panel.Body>
      <Panel.Footer>
        {canEnd ? (
          <ActionButton
            action="remove"
            data-testid="household-share-end"
            icon={LinkSlashIcon}
            onPress={onEnd}
          >
            {t("endShare")}
          </ActionButton>
        ) : null}
        <span className="flex-1" />
        <ActionButton action="done" onPress={onDone}>
          {tActions("done")}
        </ActionButton>
      </Panel.Footer>
    </>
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
  const t = useTranslations("settings.household.shares");
  const tActions = useTranslations("common.actions");
  const { renewInvite, pending } = useHouseholdShareMutations();
  const renew = async () => {
    const answer = await renewInvite(share);

    if (answer) onRenewed(shareLinkAddress(answer.url), answer.share);
  };

  return (
    <>
      <Panel.Body sections>
        {url ? (
          <LinkField
            data-testid="household-share-invite-url"
            label={t("inviteLink")}
            openable={false}
            url={url}
          />
        ) : null}
        <InviteFacts share={share} />
      </Panel.Body>
      <Panel.Footer>
        {isAdmin && !url ? (
          <ActionButton action="remove" icon={LinkSlashIcon} onPress={onEnd}>
            {t("endShare")}
          </ActionButton>
        ) : null}
        <span className="flex-1" />
        {isAdmin && !url ? (
          <ActionButton
            action="share"
            isPending={pending.renew}
            variant="primary"
            onPress={() => void renew()}
          >
            {t("newInviteLink")}
          </ActionButton>
        ) : (
          <ActionButton action="done" onPress={onDone}>
            {tActions("done")}
          </ActionButton>
        )}
      </Panel.Footer>
    </>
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
  const t = useTranslations("settings.household.shares.endModal");
  const { endShare, pending } = useHouseholdShareMutations();
  const name = share.householdName ?? "";
  const copy = share.status === "invited" ? "invite" : side === "given" ? "given" : "received";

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
      title={t(`${copy}Title`, { name })}
      onOpenChange={onOpenChange}
    >
      <p>{t(`${copy}Message`)}</p>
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
  const t = useTranslations("settings.household.shares");
  const tw = useTranslations("common.household.shares");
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
  const title =
    open?.kind === "create"
      ? t("newShare")
      : open?.kind === "invite" || share?.status === "invited"
        ? t("inviteLink")
        : (share?.householdName ?? "");
  const since = share?.acceptedAt ? (
    <>
      <span className="text-muted text-sm">{t("since", { date: share.acceptedAt.getTime() })}</span>
      {share.status === "expired" ? (
        <Chip color="warning" size="sm" variant="soft">
          {tw("expired")}
        </Chip>
      ) : null}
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
      ) : open?.kind === "invite" ? (
        <InviteBody
          isAdmin={isAdmin}
          share={open.share}
          url={open.url}
          onDone={close}
          onEnd={() => setEnding(true)}
          onRenewed={(url, renewed) => onOpen({ kind: "invite", url, share: renewed })}
        />
      ) : share?.status === "invited" ? (
        <InviteBody
          isAdmin={isAdmin}
          share={share}
          url={null}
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
