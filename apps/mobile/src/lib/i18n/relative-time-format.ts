// Hermes has no Intl.RelativeTimeFormat, which reads a spoken "tomorrow" into a date.
// One import per language in the locale catalog; relative-time-format.test.ts catches a missing one.
import "@formatjs/intl-relativetimeformat/polyfill-force.js";
import "@formatjs/intl-relativetimeformat/locale-data/ar.js";
import "@formatjs/intl-relativetimeformat/locale-data/bg.js";
import "@formatjs/intl-relativetimeformat/locale-data/cs.js";
import "@formatjs/intl-relativetimeformat/locale-data/da.js";
import "@formatjs/intl-relativetimeformat/locale-data/de.js";
import "@formatjs/intl-relativetimeformat/locale-data/en.js";
import "@formatjs/intl-relativetimeformat/locale-data/es.js";
import "@formatjs/intl-relativetimeformat/locale-data/fi.js";
import "@formatjs/intl-relativetimeformat/locale-data/fr.js";
import "@formatjs/intl-relativetimeformat/locale-data/hu.js";
import "@formatjs/intl-relativetimeformat/locale-data/it.js";
import "@formatjs/intl-relativetimeformat/locale-data/ko.js";
import "@formatjs/intl-relativetimeformat/locale-data/nl.js";
import "@formatjs/intl-relativetimeformat/locale-data/no.js";
import "@formatjs/intl-relativetimeformat/locale-data/pl.js";
import "@formatjs/intl-relativetimeformat/locale-data/pt.js";
import "@formatjs/intl-relativetimeformat/locale-data/ru.js";
import "@formatjs/intl-relativetimeformat/locale-data/sv.js";
import "@formatjs/intl-relativetimeformat/locale-data/uk.js";
