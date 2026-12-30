import type { DAVCalendar, DAVClient as DAVClientType } from "tsdav";
import tsdav from "tsdav";
import { v4 as uuidv4 } from "uuid";

import type {
  CalDavCalendarInfo,
  CalDavClientOptions,
  ConnectionTestResult,
  CreatedEvent,
  CreateEventInput,
} from "@norish/shared/contracts/dto/caldav";
import { getPageRenderersConfig } from "@norish/shared-server/config/server-config-loader";
import { createLogger } from "@norish/shared-server/logger";
import { guardedFetch, PrivateAddressError } from "@norish/shared-server/private-addresses";

import { buildIcs } from "./ics-helpers";
import { fetchTrusting, isUntrustedChain, readServerCertificate } from "./trusted-certificate";

export type { CreateEventInput, CreatedEvent, CalDavClientOptions, ConnectionTestResult };

const log = createLogger("caldav-client");
const { DAVClient } = tsdav;

/** `fetch` for one connection; the administrator's setting is read again for every request. */
function connectionFetch(trustedCertificate: string | undefined): typeof fetch {
  return async (url, init) => {
    const { allowPrivateAddresses } = await getPageRenderersConfig();

    try {
      return await (trustedCertificate
        ? fetchTrusting(trustedCertificate, allowPrivateAddresses)(url, init)
        : guardedFetch(url, init, allowPrivateAddresses));
    } catch (error) {
      // On its own it says why, where fetch's "fetch failed" would hide it from a failed sync.
      throw error instanceof Error && error.cause instanceof PrivateAddressError
        ? error.cause
        : error;
    }
  };
}

export class CalDavClient {
  private serverUrl: string;
  private calendarUrl: string | undefined;
  private username: string;
  private password: string;
  private client: DAVClientType;
  private _calendars: DAVCalendar[] | null = null;

  constructor(opts: CalDavClientOptions) {
    this.serverUrl = opts.serverUrl.trim();
    this.calendarUrl = opts.calendarUrl?.trim();
    this.username = opts.username;
    this.password = opts.password;

    if (!this.serverUrl) {
      throw new Error("CalDavClient: serverUrl is required");
    }
    if (!this.username || !this.password) {
      throw new Error("CalDavClient: username and password are required");
    }

    // Ensure serverUrl ends with /
    if (!this.serverUrl.endsWith("/")) {
      this.serverUrl += "/";
    }

    this.client = new DAVClient({
      serverUrl: this.serverUrl,
      credentials: {
        username: this.username,
        password: this.password,
      },
      authMethod: "Basic",
      defaultAccountType: "caldav",
      fetch: connectionFetch(opts.trustedCertificate),
    });
  }

  /**
   * Login and fetch calendars (cached after first call)
   * Only returns calendars that support VEVENT (not task lists)
   */
  private async ensureLoggedIn(): Promise<DAVCalendar[]> {
    if (this._calendars) {
      return this._calendars;
    }

    await this.client.login();
    const allCalendars = await this.client.fetchCalendars();

    // Filter to only calendars that support VEVENT (not VTODO task lists)
    this._calendars = allCalendars.filter((cal) => {
      // If components is not defined, assume it's a calendar
      if (!cal.components || cal.components.length === 0) {
        return true;
      }

      // Only include calendars that support VEVENT
      return cal.components.includes("VEVENT");
    });

    log.debug(
      {
        total: allCalendars.length,
        filtered: this._calendars.length,
        excluded: allCalendars
          .filter((c) => c.components && !c.components.includes("VEVENT"))
          .map((c) => c.displayName),
      },
      "Fetched and filtered calendars"
    );

    return this._calendars;
  }

  /**
   * Get the target calendar for operations
   */
  private async getTargetCalendar(): Promise<DAVCalendar> {
    const calendars = await this.ensureLoggedIn();

    if (calendars.length === 0) {
      throw new Error("No calendars found on the server");
    }

    // If calendarUrl is specified, find that calendar
    if (this.calendarUrl) {
      const target = calendars.find((c) => c.url === this.calendarUrl);

      if (target) {
        return target;
      }

      log.warn(
        { calendarUrl: this.calendarUrl, available: calendars.map((c) => c.url) },
        "Specified calendar not found, falling back to first calendar"
      );
    }

    // Fall back to first calendar
    const firstCalendar = calendars[0];

    if (!firstCalendar) {
      throw new Error("No calendars found on the server");
    }

    return firstCalendar;
  }

  /**
   * Test connection and return available calendars
   */
  async testConnection(): Promise<ConnectionTestResult> {
    try {
      const calendars = await this.ensureLoggedIn();

      return {
        success: true,
        message: `Connected successfully. Found ${calendars.length} calendar(s).`,
        calendars: calendars.map((cal) => ({
          url: cal.url,
          displayName: typeof cal.displayName === "string" ? cal.displayName : "Unnamed Calendar",
          description: cal.description,
          ctag: cal.ctag,
        })),
      };
    } catch (error) {
      log.error({ err: error }, "CalDAV connection test failed");

      const untrustedCertificate = isUntrustedChain(error)
        ? await readServerCertificate(
            this.serverUrl,
            (await getPageRenderersConfig()).allowPrivateAddresses
          )
        : null;

      return {
        ...(untrustedCertificate && { untrustedCertificate }),
        success: false,
        // fetch's own message is only "fetch failed"; the cause says why (#703).
        message:
          error instanceof Error
            ? [error.message, error.cause instanceof Error && error.cause.message]
                .filter(Boolean)
                .join(": ")
            : "Connection failed",
      };
    }
  }

  /**
   * Fetch available calendars
   */
  async fetchCalendars(): Promise<CalDavCalendarInfo[]> {
    const calendars = await this.ensureLoggedIn();

    return calendars.map((cal) => ({
      url: cal.url,
      displayName: typeof cal.displayName === "string" ? cal.displayName : "Unnamed Calendar",
      description: cal.description,
      ctag: cal.ctag,
    }));
  }

  /**
   * Create a new event. Guarded by `If-None-Match: *`, so a uid that already
   * exists on the server is a hard failure rather than a silent overwrite.
   */
  async createEvent(input: CreateEventInput): Promise<CreatedEvent> {
    return this.writeEvent(input, { replaceExisting: false });
  }

  /**
   * Write an event over the resource its uid already occupies, creating it if
   * the server no longer has it. Norish owns the events it writes, so a
   * planned item that moved or was retitled updates in place instead of
   * leaving its previous event orphaned in the calendar.
   */
  async updateEvent(input: CreateEventInput & { uid: string }): Promise<CreatedEvent> {
    return this.writeEvent(input, { replaceExisting: true });
  }

  private async writeEvent(
    input: CreateEventInput,
    { replaceExisting }: { replaceExisting: boolean }
  ): Promise<CreatedEvent> {
    const operation = replaceExisting ? "updateEvent" : "createEvent";

    if (input.end <= input.start) {
      throw new Error(`${operation}: end must be after start`);
    }

    const uid = input.uid || uuidv4();
    const ics = buildIcs({ ...input, uid });
    const filename = `${uid}.ics`;

    const targetCalendar = await this.getTargetCalendar();

    log.debug(
      { calendarUrl: targetCalendar.url, uid, summary: input.summary, replaceExisting },
      "Writing CalDAV event"
    );

    const response = await this.client.createCalendarObject({
      calendar: targetCalendar,
      iCalString: ics,
      filename,
      // tsdav sends `If-None-Match: *` to keep a create from clobbering an
      // existing resource. An update is aimed at that resource on purpose.
      headersToExclude: replaceExisting ? ["If-None-Match"] : undefined,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");

      log.error(
        {
          status: response.status,
          calendarUrl: targetCalendar.url,
          calendarDisplayName: targetCalendar.displayName,
          configuredCalendarUrl: this.calendarUrl,
          responseText: text,
        },
        `CalDAV ${operation} failed`
      );

      throw new Error(`CalDAV ${operation} failed ${response.status}: ${text}`);
    }

    const etag = response.headers.get("etag") || undefined;
    const href = `${targetCalendar.url}${filename}`;

    log.debug({ uid, href, etag, replaceExisting }, "CalDAV event written successfully");

    return {
      uid,
      href,
      etag,
      rawIcs: ics,
    };
  }

  async deleteEvent(eventUid: string): Promise<void> {
    const targetCalendar = await this.getTargetCalendar();

    log.debug({ calendarUrl: targetCalendar.url, eventUid }, "Deleting CalDAV event");

    // Fetch events to find the one to delete
    const events = await this.client.fetchCalendarObjects({
      calendar: targetCalendar,
    });

    const eventToDelete = events.find((e) => e.data?.includes(`UID:${eventUid}`));

    if (!eventToDelete) {
      log.debug({ eventUid }, "Event not found on server, skipping delete");

      return;
    }

    const response = await this.client.deleteCalendarObject({
      calendarObject: eventToDelete,
    });

    if (!response.ok && response.status !== 404) {
      throw new Error(`CalDAV deleteEvent failed ${response.status}`);
    }

    log.debug({ eventUid }, "CalDAV event deleted successfully");
  }
}

/**
 * Test CalDAV connection without saving config
 */
export async function testCalDavConnection(
  options: CalDavClientOptions
): Promise<ConnectionTestResult> {
  try {
    const client = new CalDavClient(options);

    return client.testConnection();
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Invalid configuration",
    };
  }
}
