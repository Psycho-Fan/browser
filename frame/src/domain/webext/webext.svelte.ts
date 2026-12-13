import {
  commands,
  type WebExtensionAccessRequestView,
  type WebExtensionReview,
  type WebExtensionStoreButtonState,
  type WebExtensionView,
} from "$shared/ipc/bindings";
import * as m from "$shared/i18n/messages";
import { events } from "$shared/ipc/native-events";

let available = $state<boolean | null>(null);
let installed = $state<WebExtensionView[]>([]);
let pendingReview = $state<WebExtensionReview | null>(null);
let preparing = $state(false);
let confirming = $state(false);
// The extension just added, until it has started.
let settling = $state<string | null>(null);
let failure = $state<string | null>(null);
let registryIssue = $state(false);
export const needsRefresh = () => registryIssue;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
// The Shell answers each list read with the registry as it was when the read
// ran, so a read that settles late can be older than one already applied.
let listRead = 0;
// Extensions ask for access one request at a time; later ones wait.
let accessQueue = $state<WebExtensionAccessRequestView[]>([]);
let answering = $state(false);
let accessFailure = $state<string | null>(null);
// An installed extension whose in-page Remove button was clicked; the browser's
// own remove control asks to confirm.
let removalAsked = $state<string | null>(null);
let removalTimer: ReturnType<typeof setTimeout> | undefined;
// An extension whose Remove… was chosen from its toolbar button; its row on
// the Extensions page asks to confirm.
let removalRequested = $state<string | null>(null);

export const isAvailable = () => available === true;
export const list = () => installed;
export const review = () => pendingReview;
export const isPreparing = () => preparing;
export const isConfirming = () => confirming;
export const isInstalling = () => preparing || confirming || settling !== null;
export const error = () => failure;
export const accessRequest = () => accessQueue[0] ?? null;
export const isAnswering = () => answering;
export const accessError = () => accessFailure;
export const named = (id: string) => installed.find((extension) => extension.id === id) ?? null;
export const byInstall = (install: string) =>
  installed.find((extension) => extension.install_id === install) ?? null;
export const isRemovalAsked = (id: string) => removalAsked === id;
export const settleRemovalAsk = () => (removalAsked = null);
export const requestRemoval = (id: string) => (removalRequested = id);
export const isRemovalRequested = (id: string) => removalRequested === id;
export const settleRemovalRequest = () => (removalRequested = null);

/** What the store's in-page button shows on the listing `extensionId` in
 * `tabId`; native shows it only on that listing in front. */
export function showStoreButton(
  tabId: string,
  extensionId: string,
  label: (state: WebExtensionStoreButtonState) => string,
): void {
  const state: WebExtensionStoreButtonState =
    named(extensionId) !== null ? "remove" : isInstalling() ? "adding" : "add";
  void commands.webExtensionStoreButton(tabId, extensionId, state, label(state));
}

/** A click on the in-page button starts the same review as the address
 * field's, or asks to confirm removal in the browser's own controls. */
export function listenForStoreClicks(): Promise<() => void> {
  return events.webExtensionStoreClicked.listen(({ payload }) => {
    if (named(payload.extension_id) === null) {
      void prepare(payload.tab_id);
      return;
    }
    removalAsked = payload.extension_id;
    clearTimeout(removalTimer);
    removalTimer = setTimeout(() => (removalAsked = null), 3000);
  });
}

export function listenForAccess(): Promise<() => void> {
  return events.webExtensionAccessRequested.listen((event) => {
    accessQueue = [...accessQueue, event.payload];
    if (named(event.payload.extension_id) === null) void refresh();
  });
}

export async function answerAccess(allowed: boolean): Promise<void> {
  const current = accessQueue[0];
  if (current === undefined || answering) return;
  answering = true;
  accessFailure = null;
  try {
    const result = await commands.webExtensionAnswerAccess(current, allowed);
    if (result.status === "ok") accessQueue = accessQueue.slice(1);
    else accessFailure = result.error;
  } catch (error) {
    accessFailure = String(error);
  } finally {
    answering = false;
  }
}

/** A new profile must never inherit the previous toolbar or a pending read. */
export function resetRegistry() {
  listRead++;
  clearTimeout(refreshTimer);
  installed = [];
  available = null;
  settling = null;
  registryIssue = false;
}

export function refresh(): Promise<void> {
  return readRegistry(0);
}

async function readRegistry(attempt: number): Promise<void> {
  // A manual read supersedes both an older answer and any scheduled poll.
  clearTimeout(refreshTimer);
  const read = ++listRead;
  const result = await commands.webExtensionList().catch(() => null);
  if (read !== listRead) return;
  if (result?.status !== "ok") {
    registryIssue = true;
    settling = null;
    if (available === null) available = false;
    return;
  }
  available = true;
  installed = result.data;
  registryIssue = false;
  if (settling !== null && named(settling)?.state !== "starting") settling = null;
  if (!installed.some((extension) => extension.state === "starting")) return;
  // A stalled extension must not wake the shell every 600 ms indefinitely.
  // Leave native state intact and let the manager request a fresh read.
  if (attempt >= 12) {
    registryIssue = true;
    return;
  }
  const delay = Math.min(600 * 2 ** attempt, 9600);
  refreshTimer = setTimeout(() => {
    if (read === listRead) void readRegistry(attempt + 1);
  }, delay);
}

type Reviewed =
  { status: "ok"; data: WebExtensionReview | null } | { status: "error"; error: string };

// Every way of installing ends in the same review; one runs at a time.
async function reviewing(request: () => Promise<Reviewed>): Promise<void> {
  if (preparing) return;
  preparing = true;
  failure = null;
  let result: Reviewed;
  try {
    result = await request();
  } catch {
    failure = m.webext_transport_error();
    return;
  } finally {
    preparing = false;
  }
  if (result.status === "ok") {
    pendingReview = result.data;
    failure = null;
  } else failure = result.error;
}

export const prepare = (tabId: string) => reviewing(() => commands.webExtensionPrepare(tabId));
export const chooseFile = (folder: boolean) =>
  reviewing(() => commands.webExtensionChooseFile(folder));
const prepareFile = (path: string) => reviewing(() => commands.webExtensionPrepareFile(path));
export const reviewUpdate = (id: string) => reviewing(() => commands.webExtensionReviewUpdate(id));

export function listenForDrops(accept: () => boolean = () => true): Promise<() => void> {
  return events.webExtensionDropped.listen((event) => {
    if (accept()) void prepareFile(event.payload);
  });
}

export async function confirm(reviewId: string): Promise<void> {
  const current = pendingReview;
  if (current === null || current.review_id !== reviewId || confirming) return;
  confirming = true;
  const result = await commands
    .webExtensionConfirm(current.id, current.review_id)
    .catch(() => ({ status: "error" as const, error: m.webext_transport_error() }));
  confirming = false;
  if (result.status === "ok") {
    if (pendingReview?.review_id === current.review_id) {
      pendingReview = null;
      failure = null;
    }
    settling = current.id;
    await refresh();
  } else if (pendingReview?.review_id === current.review_id) {
    failure = result.error;
  }
}

export function cancel(reviewId: string): void {
  if (pendingReview?.review_id !== reviewId || confirming) return;
  pendingReview = null;
  failure = null;
  void commands.webExtensionCancel(reviewId);
}

export async function setEnabled(id: string, enabled: boolean): Promise<void> {
  const result = await commands.webExtensionSetEnabled(id, enabled);
  failure = result.status === "ok" ? null : result.error;
  await refresh();
}

export async function setPinned(id: string, pinned: boolean): Promise<void> {
  const target = named(id);
  if (!target) return;
  const result = await commands.webExtensionSetPinned(id, pinned).catch(() => null);
  const current = named(id);
  if (current?.install_id !== target.install_id || current.profile_id !== target.profile_id) return;
  if (result?.status !== "ok") {
    failure = result?.error ?? m.webext_transport_error();
    await refresh();
    return;
  }
  failure = null;
  installed = installed.map((extension) =>
    extension === current ? { ...extension, pinned } : extension,
  );
}

export async function setAccess(id: string, mode: string, sites: string[] = []): Promise<void> {
  const result = await commands.webExtensionSetAccess(id, mode, sites);
  failure = result.status === "ok" ? null : result.error;
  await refresh();
}

export async function openOptions(id: string): Promise<void> {
  const result = await commands.webExtensionOpenOptions(id);
  if (result.status !== "ok") failure = result.error;
}

export async function retry(extension: WebExtensionView): Promise<void> {
  const result = await commands.webExtensionRetry(extension.profile_id, extension.install_id);
  failure = result.status === "ok" ? null : result.error;
  await refresh();
}

export async function uninstall(id: string): Promise<void> {
  const result = await commands.webExtensionUninstall(id);
  failure = result.status === "ok" ? null : result.error;
  await refresh();
}
