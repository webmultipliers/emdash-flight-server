/**
 * The Flight database: every sponsorship record, used tokens, daily totals and
 * the change log. It is a D1 database of its own (binding FLIGHT_DB), apart
 * from EmDash's.
 *
 * Migrations only add, but for an index that another one replaces. A step already released is never edited, so the
 * previous version still runs after a rollback. Two Workers can start at the
 * same moment: start() lets the second one use what the first one did.
 *
 * They hold tables only, never records. An empty step once added records to
 * the first installation: a database counts its steps, so the place stays.
 */

/** In SQL: what 0.94.0 sold on its channels, but for posts and episodes, is a post since then. */
export const CHANNELS_AS_POSTS = "UPDATE mentions SET kind = 'post' WHERE kind IN ('video', 'social', 'community', 'event', 'print')";

/** In SQL: a new last part for a tracked link (clicks.ts). */
export const NEW_KEY = "lower(hex(randomblob(6)))";

export const MIGRATIONS: string[][] = [
	[
		`CREATE TABLE IF NOT EXISTS sites (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			key TEXT NOT NULL UNIQUE,
			name TEXT NOT NULL,
			domains TEXT NOT NULL,
			time_zone TEXT NOT NULL,
			label TEXT NOT NULL DEFAULT 'Sponsored',
			enabled INTEGER NOT NULL DEFAULT 1
		)`,
		`CREATE TABLE IF NOT EXISTS placements (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			key TEXT NOT NULL,
			name TEXT NOT NULL,
			selector TEXT NOT NULL DEFAULT '',
			position TEXT NOT NULL DEFAULT '',
			enabled INTEGER NOT NULL DEFAULT 1,
			UNIQUE (site_id, key)
		)`,
		`CREATE TABLE IF NOT EXISTS sponsors (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL UNIQUE COLLATE NOCASE
		)`,
		`CREATE TABLE IF NOT EXISTS creatives (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sponsor_id INTEGER NOT NULL REFERENCES sponsors(id),
			format TEXT NOT NULL,
			sponsored TEXT NOT NULL,
			desc TEXT NOT NULL,
			ctatext TEXT NOT NULL,
			url TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS orders (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sponsor_id INTEGER NOT NULL REFERENCES sponsors(id),
			kind TEXT NOT NULL,
			status TEXT NOT NULL,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL
		)`,
		`CREATE TABLE IF NOT EXISTS flights (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL REFERENCES orders(id),
			creative_id INTEGER NOT NULL REFERENCES creatives(id),
			placement_id INTEGER NOT NULL REFERENCES placements(id),
			tier TEXT NOT NULL,
			share INTEGER NOT NULL DEFAULT 1,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL
		)`,
		`CREATE INDEX IF NOT EXISTS flights_placement ON flights (placement_id)`,
		`CREATE INDEX IF NOT EXISTS flights_order ON flights (order_id)`,
		// One row for each day, placement and flight.
		`CREATE TABLE IF NOT EXISTS totals (
			day TEXT NOT NULL,
			placement_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			site_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, placement_id, flight_id)
		) WITHOUT ROWID`,
		`CREATE INDEX IF NOT EXISTS totals_flight ON totals (flight_id)`,
		`CREATE TABLE IF NOT EXISTS refused (
			day TEXT NOT NULL,
			site_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			reason TEXT NOT NULL,
			refused INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, site_id, flight_id, reason)
		) WITHOUT ROWID`,
		// A token's hash and what it has counted. Nothing about the reader.
		`CREATE TABLE IF NOT EXISTS used_tokens (
			hash TEXT PRIMARY KEY,
			issued INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0
		) WITHOUT ROWID`,
		`CREATE INDEX IF NOT EXISTS used_tokens_issued ON used_tokens (issued)`,
		`CREATE TABLE IF NOT EXISTS changes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			at INTEGER NOT NULL,
			actor TEXT NOT NULL,
			via TEXT NOT NULL,
			record TEXT NOT NULL,
			record_id INTEGER NOT NULL,
			what TEXT NOT NULL
		)`,
	],
	[],
	// The full records: what an order agreed, who a sponsor is, a name for each
	// creative and order, and a switch for one flight.
	[
		"ALTER TABLE sponsors ADD COLUMN website TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsors ADD COLUMN contact TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN name TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN name TEXT NOT NULL DEFAULT ''",
		// In the currency's smallest unit. Empty when nothing was agreed yet.
		"ALTER TABLE orders ADD COLUMN amount INTEGER",
		"ALTER TABLE orders ADD COLUMN currency TEXT NOT NULL DEFAULT 'USD'",
		"ALTER TABLE orders ADD COLUMN payment TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN due TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN reference TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE flights ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1",
	],
	// The pages a site's flights can be for, and which pages and devices each
	// flight is for: comma-separated, and empty is no limit.
	[
		"ALTER TABLE sites ADD COLUMN pages TEXT NOT NULL DEFAULT '[]'",
		"ALTER TABLE flights ADD COLUMN pages TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE flights ADD COLUMN except_pages TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE flights ADD COLUMN devices TEXT NOT NULL DEFAULT ''",
	],
	[],
	// Image ads: their headline and pictures, and which formats a placement takes.
	[
		"ALTER TABLE creatives ADD COLUMN title TEXT NOT NULL DEFAULT ''",
		// Keys in the media library, and the main image's size and description.
		"ALTER TABLE creatives ADD COLUMN img TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN img_width INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE creatives ADD COLUMN img_height INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE creatives ADD COLUMN alt TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN icon TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE placements ADD COLUMN formats TEXT NOT NULL DEFAULT 'text,image'",
	],
	// The served impressions a flight was sold. 0 is no goal.
	["ALTER TABLE flights ADD COLUMN goal INTEGER NOT NULL DEFAULT 0"],
	// When a creative's preview link ends, in seconds. 0 is no link.
	["ALTER TABLE creatives ADD COLUMN preview_ends INTEGER NOT NULL DEFAULT 0"],
	// The banner sizes a placement has room for, such as 728x90, comma-separated.
	[
		"ALTER TABLE placements ADD COLUMN sizes TEXT NOT NULL DEFAULT ''",
		// How often a placement asked for an ad, and how often one was found.
		`CREATE TABLE IF NOT EXISTS requests (
			day TEXT NOT NULL,
			placement_id INTEGER NOT NULL,
			requests INTEGER NOT NULL DEFAULT 0,
			filled INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, placement_id)
		) WITHOUT ROWID`,
	],
	// What a tool named each booking it made, so asking again finds the same one.
	["CREATE TABLE IF NOT EXISTS bookings (name TEXT PRIMARY KEY, order_id INTEGER NOT NULL) WITHOUT ROWID"],
	// Selling: whether a site has a page for sponsors and what it says, what it
	// offers there, and what sponsors asked for.
	[
		"ALTER TABLE sites ADD COLUMN selling INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sites ADD COLUMN pitch TEXT NOT NULL DEFAULT ''",
		`CREATE TABLE IF NOT EXISTS packages (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			name TEXT NOT NULL,
			about TEXT NOT NULL DEFAULT '',
			placements TEXT NOT NULL,
			days INTEGER NOT NULL,
			amount INTEGER,
			currency TEXT NOT NULL DEFAULT 'USD',
			enabled INTEGER NOT NULL DEFAULT 1
		)`,
		// What the package was when it was asked for is kept with the request.
		// Its key is the sponsor's private link.
		`CREATE TABLE IF NOT EXISTS sponsor_requests (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			key TEXT NOT NULL UNIQUE,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			at INTEGER NOT NULL,
			package TEXT NOT NULL,
			placements TEXT NOT NULL,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL,
			amount INTEGER,
			currency TEXT NOT NULL,
			sponsored TEXT NOT NULL,
			website TEXT NOT NULL,
			email TEXT NOT NULL,
			desc TEXT NOT NULL,
			ctatext TEXT NOT NULL,
			url TEXT NOT NULL,
			note TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'new',
			reply TEXT NOT NULL DEFAULT '',
			order_id INTEGER
		)`,
		"CREATE INDEX IF NOT EXISTS sponsor_requests_status ON sponsor_requests (status, site_id)",
		// How many requests each scrambled address sent in a day. It names no request, and goes after a day.
		"CREATE TABLE IF NOT EXISTS request_senders (day TEXT NOT NULL, sender TEXT NOT NULL, sent INTEGER NOT NULL, PRIMARY KEY (day, sender)) WITHOUT ROWID",
	],
	// Emails to the administrators that wait to be sent (alerts.ts). A sent one is deleted.
	[
		"CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, next INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, subject TEXT NOT NULL, text TEXT NOT NULL, error TEXT NOT NULL DEFAULT '')",
	],
	// Cloudflare bills the rows a query looks at and writes, indexes included.
	// A used token's key now starts with its time (count.ts), so it needs no
	// second index. Ended flights are skipped, and a record's changes found.
	[
		"DROP INDEX IF EXISTS used_tokens_issued",
		"CREATE INDEX IF NOT EXISTS flights_running ON flights (placement_id, ends)",
		"DROP INDEX IF EXISTS flights_placement",
		"CREATE INDEX IF NOT EXISTS changes_record ON changes (record, record_id)",
	],
	// Share of voice: the part of the traffic a flight was sold, in percent. 0
	// splits what is left, as every paid flight did. A package can sell one, and a
	// request keeps what it asked for.
	["flights", "packages", "sponsor_requests"].map((table) => `ALTER TABLE ${table} ADD COLUMN voice INTEGER NOT NULL DEFAULT 0`),
	// Which pages a package is for. With choose, a sponsor picks one of them. A
	// request keeps the pages it asked for.
	[
		"ALTER TABLE packages ADD COLUMN pages TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE packages ADD COLUMN choose INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN pages TEXT NOT NULL DEFAULT ''",
	],
	[
		// The room a placement keeps for its ad, in pixels. 0 keeps none.
		"ALTER TABLE placements ADD COLUMN height INTEGER NOT NULL DEFAULT 0",
		// What an ad said before each change to it, as JSON, and when that ended, in seconds. Reports of earlier days read it.
		"CREATE TABLE IF NOT EXISTS creative_words (creative_id INTEGER NOT NULL, ended INTEGER NOT NULL, ad TEXT NOT NULL, PRIMARY KEY (creative_id, ended)) WITHOUT ROWID",
	],
	// The spot someone clicked for a placement on its website, until it is approved (pick.ts). One link at a time.
	[
		"CREATE TABLE IF NOT EXISTS picks (placement_id INTEGER PRIMARY KEY, ends INTEGER NOT NULL, selector TEXT NOT NULL DEFAULT '', position TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '')",
	],
	// An order's private links (links.ts). One that is off has no key.
	[
		"CREATE TABLE IF NOT EXISTS order_links (order_id INTEGER NOT NULL, kind TEXT NOT NULL, key TEXT UNIQUE, PRIMARY KEY (order_id, kind)) WITHOUT ROWID",
		// The UTM tags a site adds to its ads' links (utm.ts), an order's name in them, and whether a creative's link gets any.
		"ALTER TABLE sites ADD COLUMN utm TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN campaign TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN tags INTEGER NOT NULL DEFAULT 1",
		// Whether sponsors see what a package's placements did in the last 30 days.
		"ALTER TABLE packages ADD COLUMN history INTEGER NOT NULL DEFAULT 0",
	],
	// The last day a draft order holds its days. Empty holds them until it is decided, as every draft did.
	["ALTER TABLE orders ADD COLUMN held_until TEXT NOT NULL DEFAULT ''"],
	[
		// The order this one renews or makes up for, or 0, and where its sponsor pays.
		"ALTER TABLE orders ADD COLUMN follows INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN pay_url TEXT NOT NULL DEFAULT ''",
		// Money that came in for an order, or went back when the amount is below 0, in its currency's smallest unit.
		"CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, day TEXT NOT NULL, amount INTEGER NOT NULL, reference TEXT NOT NULL DEFAULT '')",
		"CREATE INDEX IF NOT EXISTS payments_order ON payments (order_id)",
	],
	// What the administrators were emailed about and is still so (watch.ts).
	["CREATE TABLE IF NOT EXISTS watched (key TEXT PRIMARY KEY, subject TEXT NOT NULL) WITHOUT ROWID"],
	[
		// The terms a site's sponsors accept. A request keeps what was agreed, as JSON in the words it was read in, and when it was answered.
		"ALTER TABLE sites ADD COLUMN terms TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN agreed TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN answered INTEGER NOT NULL DEFAULT 0",
		// Which form it was sent with, so one sent twice is kept once. Its key is made here, because the sender can choose what a form holds.
		"ALTER TABLE sponsor_requests ADD COLUMN form TEXT NOT NULL DEFAULT ''",
		"CREATE UNIQUE INDEX IF NOT EXISTS sponsor_requests_form ON sponsor_requests (form) WHERE form <> ''",
	],
	[
		// What the operator wrote down about a sponsor, for themselves. Their contacts are lines in the column there was.
		"ALTER TABLE sponsors ADD COLUMN notes TEXT NOT NULL DEFAULT ''",
		// How a site's pages for sponsors look: a picture's key, and a color such as #0a7d4b.
		"ALTER TABLE sites ADD COLUMN logo TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN color TEXT NOT NULL DEFAULT ''",
	],
	[
		// What a sponsor said about an ad on their private page (approvals.ts), with the ad's words as JSON.
		"CREATE TABLE IF NOT EXISTS ad_answers (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, creative_id INTEGER NOT NULL, at INTEGER NOT NULL, ad TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '')",
		"CREATE INDEX IF NOT EXISTS ad_answers_order ON ad_answers (order_id)",
		"CREATE INDEX IF NOT EXISTS ad_answers_creative ON ad_answers (creative_id)",
		// The page a creative's preview link opens, so that its sponsor's page can link to it.
		"ALTER TABLE creatives ADD COLUMN preview_page TEXT NOT NULL DEFAULT ''",
	],
	// How often each placement was asked for in each hour, for eight days (pulse.ts). An hour is counted from 1970.
	[
		"CREATE TABLE IF NOT EXISTS pulse (hour INTEGER NOT NULL, placement_id INTEGER NOT NULL, asked INTEGER NOT NULL, PRIMARY KEY (hour, placement_id)) WITHOUT ROWID",
	],
	[
		// Whether a site's sponsors are emailed, and where their replies go. How often an order's sponsor gets its results.
		"ALTER TABLE sites ADD COLUMN letters TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN reply_to TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN reports TEXT NOT NULL DEFAULT ''",
		// Emails to sponsors (letters.ts). A key says what one is about, so it is written once, also after its words are gone.
		`CREATE TABLE IF NOT EXISTS letters (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			key TEXT NOT NULL UNIQUE,
			kind TEXT NOT NULL,
			order_id INTEGER NOT NULL DEFAULT 0,
			request_id INTEGER NOT NULL DEFAULT 0,
			site_id INTEGER NOT NULL,
			at INTEGER NOT NULL,
			address TEXT NOT NULL,
			subject TEXT NOT NULL,
			text TEXT NOT NULL,
			status TEXT NOT NULL,
			next INTEGER NOT NULL,
			tries INTEGER NOT NULL DEFAULT 0,
			error TEXT NOT NULL DEFAULT '',
			sent INTEGER NOT NULL DEFAULT 0,
			stop TEXT NOT NULL DEFAULT ''
		)`,
		"CREATE INDEX IF NOT EXISTS letters_next ON letters (next) WHERE status = 'waiting'",
		"CREATE INDEX IF NOT EXISTS letters_stop ON letters (stop) WHERE stop <> ''",
	],
	// The weekdays and hours a flight is for: "mon,tue" and "9-17". Empty is no limit.
	["ALTER TABLE flights ADD COLUMN weekdays TEXT NOT NULL DEFAULT ''", "ALTER TABLE flights ADD COLUMN hours TEXT NOT NULL DEFAULT ''"],
	[
		// The other ads of a flight, and how often its first one shows against them (ads.ts).
		"ALTER TABLE flights ADD COLUMN turns INTEGER NOT NULL DEFAULT 1",
		"ALTER TABLE flights ADD COLUMN more TEXT NOT NULL DEFAULT ''",
		// A flight's day in totals names the first ad it counted that day. This is the part of that row that belongs to its other ads.
		`CREATE TABLE IF NOT EXISTS ad_totals (
			day TEXT NOT NULL,
			placement_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, placement_id, flight_id, creative_id)
		) WITHOUT ROWID`,
		"CREATE INDEX IF NOT EXISTS ad_totals_flight ON ad_totals (flight_id)",
	],
	// 0.18.0: pictures from sponsors. A package says whether they can send one. A request keeps its picture's private name (pictures.ts).
	[
		"ALTER TABLE packages ADD COLUMN pictures INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN format TEXT NOT NULL DEFAULT 'text'",
		...["title", "alt", "img"].map((name) => `ALTER TABLE sponsor_requests ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`),
		...["img_width", "img_height"].map((name) => `ALTER TABLE sponsor_requests ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`),
	],
	// 0.19.0: what a sponsor sells, so that competitors don't share a page. Decisions read only the index.
	[
		"ALTER TABLE sponsors ADD COLUMN categories TEXT NOT NULL DEFAULT ''",
		"CREATE INDEX IF NOT EXISTS sponsors_categories ON sponsors (id, categories) WHERE categories <> ''",
	],
	// Whether an order has the pages it shows on to itself, with no other sponsor in any placement.
	["packages", "sponsor_requests", "orders"].map((table) => `ALTER TABLE ${table} ADD COLUMN whole INTEGER NOT NULL DEFAULT 0`),
	// 0.20.0: newsletters, sold by the issue. A mention is one sponsor's spot in one issue. A request keeps the issues it asked for, and the last day of its part on the website.
	[
		`CREATE TABLE IF NOT EXISTS newsletters (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			name TEXT NOT NULL,
			spots INTEGER NOT NULL DEFAULT 1,
			enabled INTEGER NOT NULL DEFAULT 1
		)`,
		`CREATE TABLE IF NOT EXISTS issues (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			newsletter_id INTEGER NOT NULL REFERENCES newsletters(id),
			day TEXT NOT NULL,
			name TEXT NOT NULL DEFAULT '',
			spots INTEGER NOT NULL DEFAULT 1
		)`,
		"CREATE INDEX IF NOT EXISTS issues_newsletter ON issues (newsletter_id, day)",
		`CREATE TABLE IF NOT EXISTS mentions (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL REFERENCES orders(id),
			creative_id INTEGER NOT NULL DEFAULT 0,
			issue_id INTEGER NOT NULL DEFAULT 0
		)`,
		"CREATE INDEX IF NOT EXISTS mentions_order ON mentions (order_id)",
		"CREATE INDEX IF NOT EXISTS mentions_issue ON mentions (issue_id)",
		"ALTER TABLE packages ADD COLUMN newsletter_id INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN issues INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN issues TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN placed_until TEXT NOT NULL DEFAULT ''",
	],
	// 0.21.0: tracked links (clicks.ts). A mention can also be a sponsored post or a podcast episode, which has a site, a name and a day of its own. A visit is kept for minutes, until it is added to the totals.
	[
		"ALTER TABLE mentions ADD COLUMN kind TEXT NOT NULL DEFAULT 'issue'",
		"ALTER TABLE mentions ADD COLUMN site_id INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE mentions ADD COLUMN name TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE mentions ADD COLUMN day TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE mentions ADD COLUMN url TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE mentions ADD COLUMN link TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE mentions ADD COLUMN reach INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE mentions ADD COLUMN key TEXT NOT NULL DEFAULT ''",
		"CREATE UNIQUE INDEX IF NOT EXISTS mentions_key ON mentions (key) WHERE key <> ''",
		"ALTER TABLE issues ADD COLUMN time TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE issues ADD COLUMN sends INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE issues ADD COLUMN opens INTEGER NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS link_visits (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			mention_id INTEGER NOT NULL,
			issue_id INTEGER NOT NULL,
			day TEXT NOT NULL,
			at INTEGER NOT NULL,
			sender TEXT NOT NULL,
			browser TEXT NOT NULL,
			sign TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS link_totals (
			mention_id INTEGER NOT NULL,
			day TEXT NOT NULL,
			clicks INTEGER NOT NULL DEFAULT 0,
			automatic INTEGER NOT NULL DEFAULT 0,
			repeats INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (mention_id, day)
		) WITHOUT ROWID`,
	],
	// 0.22.0: a site sets its own daily limit, and a flight can be for some countries.
	[
		"ALTER TABLE sites ADD COLUMN ceiling INTEGER NOT NULL DEFAULT 20000",
		// The countries a flight is for: "US,CA". Empty is no limit.
		"ALTER TABLE flights ADD COLUMN countries TEXT NOT NULL DEFAULT ''",
	],
	// 0.23.0: what is over can be archived, and a screen reads only its own records.
	[
		"ALTER TABLE sponsors ADD COLUMN archived INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE creatives ADD COLUMN archived INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN archived INTEGER NOT NULL DEFAULT 0",
		"CREATE INDEX IF NOT EXISTS orders_sponsor ON orders (sponsor_id)",
		"CREATE INDEX IF NOT EXISTS orders_follows ON orders (follows) WHERE follows <> 0",
		"CREATE INDEX IF NOT EXISTS creatives_sponsor ON creatives (sponsor_id)",
		"CREATE INDEX IF NOT EXISTS sponsor_requests_order ON sponsor_requests (order_id) WHERE order_id IS NOT NULL",
	],
	// 0.24.0: people who do one job, for some sites. What one of them adds belongs to their site until it is used.
	[
		"CREATE TABLE IF NOT EXISTS staff (person TEXT PRIMARY KEY, job TEXT NOT NULL, sites TEXT NOT NULL DEFAULT '') WITHOUT ROWID",
		"ALTER TABLE sponsors ADD COLUMN made_for INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE creatives ADD COLUMN made_for INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN made_for INTEGER NOT NULL DEFAULT 0",
	],
	// 0.25.0: other tools, told by a message (kind "send") or let in to read (kind "read"). How far each was told is the newest change and request it had.
	[
		`CREATE TABLE IF NOT EXISTS connections (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			kind TEXT NOT NULL,
			name TEXT NOT NULL,
			url TEXT NOT NULL DEFAULT '',
			secret TEXT NOT NULL UNIQUE,
			covers TEXT NOT NULL,
			people INTEGER NOT NULL DEFAULT 0,
			enabled INTEGER NOT NULL DEFAULT 1,
			last_change INTEGER NOT NULL DEFAULT 0,
			last_request INTEGER NOT NULL DEFAULT 0,
			next INTEGER NOT NULL DEFAULT 0,
			tries INTEGER NOT NULL DEFAULT 0,
			error TEXT NOT NULL DEFAULT '',
			used INTEGER NOT NULL DEFAULT 0
		)`,
	],
	[
		// What was read from another ad server's file, until it is imported, and then what the import made.
		`CREATE TABLE imports (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			at INTEGER NOT NULL,
			actor TEXT NOT NULL,
			origin TEXT NOT NULL,
			source TEXT NOT NULL,
			choices TEXT NOT NULL,
			made TEXT NOT NULL DEFAULT '',
			done INTEGER NOT NULL DEFAULT 0,
			undone INTEGER NOT NULL DEFAULT 0
		)`,
	],
	// 0.26.2: the hourly look at the emails to sponsors and at what sponsors said finds what waits, and the words that are to go, without reading the rest.
	[
		"CREATE INDEX IF NOT EXISTS letters_status ON letters (status)",
		"CREATE INDEX IF NOT EXISTS ad_answers_status ON ad_answers (status)",
		"CREATE INDEX IF NOT EXISTS letters_words ON letters (at) WHERE address <> '' OR text <> ''",
	],
	// 0.27.0: HTML ads. The code is apart from the creatives, so that a decision reads only its name.
	[
		"CREATE TABLE IF NOT EXISTS ad_code (key TEXT PRIMARY KEY, bundle TEXT NOT NULL, html TEXT NOT NULL, files TEXT NOT NULL, opens INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL)",
		"ALTER TABLE creatives ADD COLUMN code TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN size TEXT NOT NULL DEFAULT ''",
		"CREATE INDEX IF NOT EXISTS creatives_code ON creatives (code) WHERE code <> ''",
	],
	[
		// Payments through a service such as Stripe (pay.ts): the operator's account, the pages opened to pay on, and what came of them.
		`CREATE TABLE IF NOT EXISTS pay_accounts (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			secret TEXT NOT NULL,
			live INTEGER NOT NULL,
			at INTEGER NOT NULL,
			looked INTEGER NOT NULL,
			tries INTEGER NOT NULL DEFAULT 0,
			error TEXT NOT NULL DEFAULT ''
		)`,
		`CREATE TABLE IF NOT EXISTS checkouts (
			ref TEXT PRIMARY KEY,
			order_id INTEGER NOT NULL,
			session TEXT NOT NULL DEFAULT '',
			amount INTEGER NOT NULL,
			currency TEXT NOT NULL,
			live INTEGER NOT NULL,
			status TEXT NOT NULL,
			error TEXT NOT NULL DEFAULT '',
			at INTEGER NOT NULL,
			ends INTEGER NOT NULL
		)`,
		"CREATE INDEX IF NOT EXISTS checkouts_order ON checkouts (order_id)",
		"CREATE INDEX IF NOT EXISTS checkouts_waiting ON checkouts (status) WHERE status IN ('open', 'sent')",
		"ALTER TABLE payments ADD COLUMN source TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE payments ADD COLUMN external TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE payments ADD COLUMN disputed TEXT NOT NULL DEFAULT ''",
		"CREATE UNIQUE INDEX IF NOT EXISTS payments_external ON payments (external) WHERE external <> ''",
		"ALTER TABLE packages ADD COLUMN prepaid INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN prepaid INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN prepaid INTEGER NOT NULL DEFAULT 0",
	],
	// Whether an order's sponsor sees the part of the views they were sold and got (audit.ts).
	["ALTER TABLE orders ADD COLUMN shares INTEGER NOT NULL DEFAULT 0"],
	// A site's page for its readers that names its sponsors, and the sponsors who are named on such pages.
	["ALTER TABLE sites ADD COLUMN listing INTEGER NOT NULL DEFAULT 0", "ALTER TABLE sponsors ADD COLUMN listed INTEGER NOT NULL DEFAULT 0"],
	// What readers report about an ad, as totals for each day, and the showings that were reported, so each is only once (reports.ts).
	[
		"ALTER TABLE sites ADD COLUMN why INTEGER NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS reader_reports (
			day TEXT NOT NULL,
			site_id INTEGER NOT NULL,
			placement_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			reason TEXT NOT NULL,
			reports INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, flight_id, creative_id, placement_id, reason)
		) WITHOUT ROWID`,
		"CREATE TABLE IF NOT EXISTS reported_tokens (hash TEXT PRIMARY KEY, issued INTEGER NOT NULL) WITHOUT ROWID",
	],
	// How often an ad could have shown and didn't, because the reader had asked their browser not to show its sponsor. Totals for each day, and nothing about who.
	[
		`CREATE TABLE IF NOT EXISTS hidden_totals (
			day TEXT NOT NULL,
			site_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			times INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, site_id, flight_id)
		) WITHOUT ROWID`,
	],
	// How long ads stayed in view once they were seen: the seconds, and how many showings they are of, because not every showing says.
	[
		"ALTER TABLE sites ADD COLUMN timing INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE totals ADD COLUMN seconds INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE totals ADD COLUMN timed INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE ad_totals ADD COLUMN seconds INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE ad_totals ADD COLUMN timed INTEGER NOT NULL DEFAULT 0",
	],
	// How many days a sponsor has to renew before the days after theirs are offered to others. 0 is none.
	[
		"ALTER TABLE packages ADD COLUMN renew_days INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN renew_days INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN renew_days INTEGER NOT NULL DEFAULT 0",
	],
	// What 1,000 seen ads are worth to the operator, for the suggested price, and what changes a package's price: seasons, asking early, and taking it all together.
	[
		"ALTER TABLE packages ADD COLUMN rate INTEGER",
		"ALTER TABLE packages ADD COLUMN seasons TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE packages ADD COLUMN early_days INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN early_percent INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN bundle INTEGER NOT NULL DEFAULT 0",
	],
	// Discount codes for the page for sponsors: a percentage or an amount off, for some packages or all. The uses are its
	// requests that weren't declined, and spent holds the ones that were booked and deleted since.
	[
		`CREATE TABLE IF NOT EXISTS codes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			code TEXT NOT NULL,
			note TEXT NOT NULL DEFAULT '',
			packages TEXT NOT NULL DEFAULT '',
			percent INTEGER NOT NULL DEFAULT 0,
			amount INTEGER,
			currency TEXT NOT NULL DEFAULT 'USD',
			ends TEXT NOT NULL DEFAULT '',
			uses INTEGER NOT NULL DEFAULT 0,
			spent INTEGER NOT NULL DEFAULT 0,
			enabled INTEGER NOT NULL DEFAULT 1,
			UNIQUE (site_id, code)
		)`,
		"ALTER TABLE sponsor_requests ADD COLUMN code_id INTEGER NOT NULL DEFAULT 0",
		"CREATE INDEX IF NOT EXISTS sponsor_requests_code ON sponsor_requests (code_id) WHERE code_id <> 0",
	],
	// What a package's price goes up by on days with little left, such as "last 25% +20%".
	["ALTER TABLE packages ADD COLUMN rises TEXT NOT NULL DEFAULT ''"],
	// Who wanted days that were taken. freed is since when they are free again, and offered when the operator said so to them.
	[
		`CREATE TABLE IF NOT EXISTS waitlist (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			package_id INTEGER NOT NULL,
			page TEXT NOT NULL DEFAULT '',
			starts TEXT NOT NULL,
			ends TEXT NOT NULL,
			email TEXT NOT NULL,
			at INTEGER NOT NULL,
			freed INTEGER NOT NULL DEFAULT 0,
			offered INTEGER NOT NULL DEFAULT 0
		)`,
		"CREATE UNIQUE INDEX IF NOT EXISTS waitlist_once ON waitlist (package_id, page, starts, lower(email)) WHERE offered = 0",
		"CREATE INDEX IF NOT EXISTS waitlist_site ON waitlist (site_id)",
	],
	// What was offered to one sponsor, in the words they read. It is written once. One of package_id and order_id says what it was made from.
	[
		`CREATE TABLE IF NOT EXISTS proposals (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			package_id INTEGER NOT NULL DEFAULT 0,
			order_id INTEGER NOT NULL DEFAULT 0,
			key TEXT UNIQUE,
			sponsor TEXT NOT NULL,
			price TEXT NOT NULL,
			ends TEXT NOT NULL,
			words TEXT NOT NULL,
			at INTEGER NOT NULL
		)`,
		"CREATE INDEX IF NOT EXISTS proposals_package ON proposals (package_id) WHERE package_id <> 0",
		"CREATE INDEX IF NOT EXISTS proposals_order ON proposals (order_id) WHERE order_id <> 0",
	],
	// Insertion orders: whom an order's document names while its sponsor is asked to accept it, and those that were accepted, word for word.
	[
		`CREATE TABLE IF NOT EXISTS agreement_asks (
			order_id INTEGER PRIMARY KEY,
			site_id INTEGER NOT NULL,
			publisher TEXT NOT NULL,
			sponsor TEXT NOT NULL,
			at INTEGER NOT NULL
		)`,
		"CREATE INDEX IF NOT EXISTS agreement_asks_site ON agreement_asks (site_id, at)",
		`CREATE TABLE IF NOT EXISTS agreements (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL,
			words TEXT NOT NULL,
			hash TEXT NOT NULL,
			deal TEXT NOT NULL,
			name TEXT NOT NULL,
			at INTEGER NOT NULL,
			cleared INTEGER NOT NULL DEFAULT 0
		)`,
		"CREATE INDEX IF NOT EXISTS agreements_order ON agreements (order_id)",
	],
	// Who the operator wants to pitch (prospects.ts), until they are a sponsor or a year went by.
	[
		`CREATE TABLE IF NOT EXISTS prospects (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL REFERENCES sites(id),
			name TEXT NOT NULL,
			website TEXT NOT NULL DEFAULT '',
			contact TEXT NOT NULL DEFAULT '',
			source TEXT NOT NULL DEFAULT '',
			pitch TEXT NOT NULL DEFAULT '',
			package_id INTEGER NOT NULL DEFAULT 0,
			starts TEXT NOT NULL DEFAULT '',
			touched TEXT NOT NULL DEFAULT '',
			next TEXT NOT NULL DEFAULT '',
			notes TEXT NOT NULL DEFAULT '',
			at INTEGER NOT NULL
		)`,
		"CREATE INDEX IF NOT EXISTS prospects_next ON prospects (next)",
	],
	// Packages that take offers until a day, and which one an offer is for.
	[
		"ALTER TABLE packages ADD COLUMN offers_until TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN offers_until TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN offer_for INTEGER NOT NULL DEFAULT 0",
	],
	// What was received for an order that isn't paid with money, and what that is worth. Its own value is its amount.
	["ALTER TABLE orders ADD COLUMN trade TEXT NOT NULL DEFAULT ''", "ALTER TABLE orders ADD COLUMN trade_value INTEGER"],
	// Credit a sponsor was given, and each part of it that was used, put back or ended (credits.ts). A line is never changed.
	[
		`CREATE TABLE credits (id INTEGER PRIMARY KEY AUTOINCREMENT, sponsor_id INTEGER NOT NULL, order_id INTEGER NOT NULL DEFAULT 0, of_id INTEGER NOT NULL DEFAULT 0, kind TEXT NOT NULL,
			amount INTEGER NOT NULL, currency TEXT NOT NULL, why TEXT NOT NULL DEFAULT '', ends TEXT NOT NULL DEFAULT '', day TEXT NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL DEFAULT '')`,
		"CREATE INDEX credits_sponsor ON credits (sponsor_id)",
		"CREATE INDEX credits_order ON credits (order_id)",
		"CREATE INDEX credits_of ON credits (of_id)",
	],
	// The parts an order is paid in, as JSON: a day and an amount each. And whether the first one is enough to go live.
	["ALTER TABLE orders ADD COLUMN parts TEXT NOT NULL DEFAULT ''", "ALTER TABLE orders ADD COLUMN deposit INTEGER NOT NULL DEFAULT 0"],
	// What each order earned in a month that is over, and which months were closed (earned.ts). A line is never changed.
	[
		`CREATE TABLE earned (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, month TEXT NOT NULL, of_month TEXT NOT NULL,
			amount INTEGER NOT NULL, currency TEXT NOT NULL, why TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL)`,
		"CREATE INDEX earned_month ON earned (month)",
		"CREATE INDEX earned_order ON earned (order_id)",
		"CREATE TABLE months (month TEXT PRIMARY KEY, change_id INTEGER NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID",
	],
	// On which days after a payment was due its sponsor is emailed again, and after how many the operator is told (letters.ts).
	["ALTER TABLE sites ADD COLUMN chase TEXT NOT NULL DEFAULT ''", "ALTER TABLE sites ADD COLUMN chase_tell INTEGER NOT NULL DEFAULT 0"],
	// Invoices and credit notes (invoices.ts). One is never changed or deleted, so a site's numbers have no gaps.
	[
		`CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, site_id INTEGER NOT NULL, order_id INTEGER NOT NULL, sponsor_id INTEGER NOT NULL, kind TEXT NOT NULL, of_id INTEGER NOT NULL DEFAULT 0,
			number INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, key TEXT UNIQUE, amount INTEGER NOT NULL, tax INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL, day TEXT NOT NULL, due TEXT NOT NULL DEFAULT '',
			words TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (site_id, number))`,
		"CREATE INDEX invoices_order ON invoices (order_id)",
		"CREATE INDEX invoices_sponsor ON invoices (sponsor_id)",
		"CREATE INDEX invoices_day ON invoices (day)",
		"ALTER TABLE sites ADD COLUMN business TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN pay_to TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN tax_label TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN invoice_prefix TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sites ADD COLUMN invoice_first INTEGER NOT NULL DEFAULT 1",
		"ALTER TABLE sponsors ADD COLUMN billing TEXT NOT NULL DEFAULT ''",
	],
	// Who gets a part of what orders earned, and what each was due once a month was closed (shares.ts). A line of these is never changed.
	[
		"CREATE TABLE payees (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, at INTEGER NOT NULL)",
		`CREATE TABLE shares (id INTEGER PRIMARY KEY AUTOINCREMENT, payee_id INTEGER NOT NULL, record TEXT NOT NULL, record_id INTEGER NOT NULL, part INTEGER NOT NULL, starts TEXT NOT NULL,
			at INTEGER NOT NULL, actor TEXT NOT NULL)`,
		"CREATE INDEX shares_record ON shares (record_id, record)",
		`CREATE TABLE dues (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, payee_id INTEGER NOT NULL, month TEXT NOT NULL, of_month TEXT NOT NULL,
			amount INTEGER NOT NULL, currency TEXT NOT NULL)`,
		"CREATE INDEX dues_month ON dues (month)",
		"CREATE INDEX dues_order ON dues (order_id)",
		// The package something was asked for from, or 0, because a package can have shares of its own.
		"ALTER TABLE sponsor_requests ADD COLUMN package_id INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN package_id INTEGER NOT NULL DEFAULT 0",
	],
	// What the operator's accounting program calls its accounts (books.ts), as JSON. There is one row at most.
	["CREATE TABLE books (id INTEGER PRIMARY KEY, names TEXT NOT NULL)"],
	// The last day for an order's ad: its words, its picture and its sponsor's yes. Empty is none.
	["ALTER TABLE orders ADD COLUMN ad_due TEXT NOT NULL DEFAULT ''"],
	// Whether the links of ads opened, as of some days ago (follow.ts). Nothing of the pages is in it.
	["CREATE TABLE followed (url TEXT PRIMARY KEY, at INTEGER NOT NULL, state TEXT NOT NULL, says TEXT NOT NULL)"],
	// 0.56.0: a change can come in a few versions, sent together (approvals.ts). became is the creative one was made into, or 0, and answered is when the operator did.
	[
		"ALTER TABLE ad_answers ADD COLUMN version INTEGER NOT NULL DEFAULT 1",
		"ALTER TABLE ad_answers ADD COLUMN became INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE ad_answers ADD COLUMN answered INTEGER NOT NULL DEFAULT 0",
		"CREATE INDEX ad_answers_became ON ad_answers (became) WHERE became > 0",
		// What a sponsor and the people here wrote to each other about an ad (talk.ts). side is sponsor or us, and name is who of us.
		"CREATE TABLE ad_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, creative_id INTEGER NOT NULL, order_id INTEGER NOT NULL, at INTEGER NOT NULL, side TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', words TEXT NOT NULL)",
		"CREATE INDEX ad_notes_creative ON ad_notes (creative_id)",
		"CREATE INDEX ad_notes_order ON ad_notes (order_id)",
		// Every size of a request's banner but the first, as JSON (Cut in pictures.ts), the picture they were cut from, and the point that stays in view.
		"ALTER TABLE sponsor_requests ADD COLUMN sizes TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN original TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN focus TEXT NOT NULL DEFAULT ''",
		// The sponsor whose private page it was sent from, or 0.
		"ALTER TABLE sponsor_requests ADD COLUMN sent_by INTEGER NOT NULL DEFAULT 0",
		// The pictures a sponsor can use again (shelf.ts).
		"CREATE TABLE sponsor_pictures (id INTEGER PRIMARY KEY AUTOINCREMENT, sponsor_id INTEGER NOT NULL, at INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', img TEXT NOT NULL, img_width INTEGER NOT NULL, img_height INTEGER NOT NULL)",
		"CREATE INDEX sponsor_pictures_sponsor ON sponsor_pictures (sponsor_id)",
	],
	// What a sponsor may change in a running order by themselves, and what they asked for (amend.ts).
	[
		"ALTER TABLE packages ADD COLUMN changing INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN voice_least INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN voice_most INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE packages ADD COLUMN pause_most INTEGER NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS order_changes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL,
			at INTEGER NOT NULL,
			kind TEXT NOT NULL,
			voice INTEGER NOT NULL DEFAULT 0,
			was INTEGER NOT NULL DEFAULT 0,
			starts TEXT NOT NULL DEFAULT '',
			days INTEGER NOT NULL DEFAULT 0,
			creative_id INTEGER NOT NULL DEFAULT 0,
			img TEXT NOT NULL DEFAULT '',
			img_width INTEGER NOT NULL DEFAULT 0,
			img_height INTEGER NOT NULL DEFAULT 0,
			price INTEGER,
			currency TEXT NOT NULL DEFAULT '',
			basis TEXT NOT NULL DEFAULT '',
			paid INTEGER NOT NULL DEFAULT 0,
			status TEXT NOT NULL,
			mark TEXT NOT NULL DEFAULT '',
			reply TEXT NOT NULL DEFAULT '',
			answered INTEGER NOT NULL DEFAULT 0,
			tell INTEGER NOT NULL DEFAULT 0
		)`,
		"CREATE INDEX IF NOT EXISTS order_changes_order ON order_changes (order_id)",
		"CREATE INDEX IF NOT EXISTS order_changes_status ON order_changes (status)",
		"ALTER TABLE checkouts ADD COLUMN change_id INTEGER NOT NULL DEFAULT 0",
	],
	// Who signs in for which sponsors (accounts.ts), and what lets them in (signin.ts), which no backup holds.
	[
		"CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, handle TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)",
		"CREATE TABLE account_sponsors (account_id INTEGER NOT NULL, sponsor_id INTEGER NOT NULL, role TEXT NOT NULL, PRIMARY KEY (account_id, sponsor_id))",
		"CREATE INDEX account_sponsors_sponsor ON account_sponsors (sponsor_id)",
		"CREATE TABLE account_passkeys (id TEXT PRIMARY KEY, account_id INTEGER NOT NULL, public_key TEXT NOT NULL, algorithm INTEGER NOT NULL, counter INTEGER NOT NULL, host TEXT NOT NULL, at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)",
		"CREATE INDEX account_passkeys_account ON account_passkeys (account_id)",
		"CREATE TABLE account_invites (account_id INTEGER PRIMARY KEY, hash TEXT NOT NULL UNIQUE, ends INTEGER NOT NULL)",
		"CREATE TABLE account_sessions (hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL, passkey TEXT NOT NULL, at INTEGER NOT NULL, ends INTEGER NOT NULL)",
		"CREATE INDEX account_sessions_account ON account_sessions (account_id)",
		"CREATE TABLE account_answers (hash TEXT PRIMARY KEY, ends INTEGER NOT NULL)",
	],
	// 0.60.0: what each line of an order costs, in its currency's smallest unit (prices.ts). Empty where nobody said.
	["ALTER TABLE flights ADD COLUMN price INTEGER", "ALTER TABLE mentions ADD COLUMN price INTEGER"],
	// 0.65.0: a post or an episode in a package, what each of its parts costs (pricing.ts), and the same in a request. A code can be for all of them.
	[
		"ALTER TABLE packages ADD COLUMN post TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE packages ADD COLUMN post_price INTEGER",
		"ALTER TABLE packages ADD COLUMN issues_price INTEGER",
		"ALTER TABLE codes ADD COLUMN wide INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE sponsor_requests ADD COLUMN post TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN brief TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN post_price INTEGER",
		"ALTER TABLE sponsor_requests ADD COLUMN issues_price INTEGER",
	],
	// 0.66.0: what a placement shows when nothing is sold, step by step (fills.ts), the words of its thank-you, and how often that was the answer.
	[
		"ALTER TABLE placements ADD COLUMN fill_1 TEXT NOT NULL DEFAULT 'house'",
		"ALTER TABLE placements ADD COLUMN fill_2 TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE placements ADD COLUMN fill_3 TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE placements ADD COLUMN thanks TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE requests ADD COLUMN thanks INTEGER NOT NULL DEFAULT 0",
	],
	// 0.67.0: which companies' code an ad has and what a reader has to allow for it (consent.ts), whether a placement's tag and a site's ads wait for that, and whether a site asks for no ad before a reader said yes.
	[
		"ALTER TABLE creatives ADD COLUMN companies TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN needs TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE placements ADD COLUMN consent INTEGER NOT NULL DEFAULT 1",
		// 2 is a site from before, where nobody has said.
		"ALTER TABLE sites ADD COLUMN holds INTEGER NOT NULL DEFAULT 2",
		"ALTER TABLE sites ADD COLUMN waits INTEGER NOT NULL DEFAULT 0",
		"CREATE INDEX creatives_needs ON creatives (needs) WHERE needs <> ''",
	],
	// 0.68.0: a line of a paid order that is traded or given free (prices.ts). Empty is paid.
	["ALTER TABLE flights ADD COLUMN pays TEXT NOT NULL DEFAULT ''", "ALTER TABLE mentions ADD COLUMN pays TEXT NOT NULL DEFAULT ''"],
	// 0.72.0: the change of an order a payment was for, and a refund of one (amend.ts). 0 is for the order itself.
	// And how many seconds of Stripe's news one look reads, while it catches up on more than it can read at once (pay.ts). 0 is all of it.
	["ALTER TABLE payments ADD COLUMN change_id INTEGER NOT NULL DEFAULT 0", "ALTER TABLE pay_accounts ADD COLUMN reach INTEGER NOT NULL DEFAULT 0"],
	// When each job of the trigger last worked, what went wrong since, and whether the administrators were told (jobs.ts).
	[
		"CREATE TABLE IF NOT EXISTS jobs (name TEXT PRIMARY KEY, worked INTEGER NOT NULL, error TEXT NOT NULL DEFAULT '', told INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID",
	],
	// What each ad of a flight did on days that are over, added up (sums.ts), and the orders that have whole pages, which an audit looks for.
	[
		`CREATE TABLE IF NOT EXISTS sums (
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			site_id INTEGER NOT NULL,
			served INTEGER NOT NULL DEFAULT 0,
			seen INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (flight_id, creative_id, site_id)
		) WITHOUT ROWID`,
		"CREATE INDEX IF NOT EXISTS orders_whole ON orders (whole) WHERE whole = 1",
	],
	// Another picture of an ad, for pages that are dark.
	["ALTER TABLE creatives ADD COLUMN dark TEXT NOT NULL DEFAULT ''"],
	// The other cards of a cards ad, and what readers did in an ad besides opening it (acts.ts). `today` is what the last day has of it, for the daily limit.
	[
		"ALTER TABLE creatives ADD COLUMN cards TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE used_tokens ADD COLUMN acts TEXT NOT NULL DEFAULT ''",
		`CREATE TABLE IF NOT EXISTS acts (
			creative_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			act TEXT NOT NULL,
			day TEXT NOT NULL,
			today INTEGER NOT NULL DEFAULT 0,
			times INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (creative_id, flight_id, act)
		) WITHOUT ROWID`,
	],
	// What an ad says from some days on, and the day it counts down to with what it says afterwards.
	[
		"ALTER TABLE creatives ADD COLUMN stretches TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN counts_to TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN after TEXT NOT NULL DEFAULT ''",
	],
	// A coupon's code and its last day, and how often it was redeemed: the newest number that each side typed.
	[
		"ALTER TABLE creatives ADD COLUMN coupon TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE creatives ADD COLUMN coupon_ends TEXT NOT NULL DEFAULT ''",
		`CREATE TABLE IF NOT EXISTS redeemed (
			creative_id INTEGER NOT NULL,
			side TEXT NOT NULL,
			times INTEGER NOT NULL,
			at INTEGER NOT NULL,
			PRIMARY KEY (creative_id, side)
		) WITHOUT ROWID`,
	],
	// The answers of a poll, each on a line.
	["ALTER TABLE creatives ADD COLUMN answers TEXT NOT NULL DEFAULT ''"],
	// A film or a recording: its key in the media library, its size and length as they were when it was chosen, its captions, whether nothing is said in it, and what is. And whether a placement's films may begin by themselves.
	[
		...["film", "film_size", "seconds", "captions", "silent", "spoken"].map((name) => `ALTER TABLE creatives ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`),
		"ALTER TABLE placements ADD COLUMN autoplay INTEGER NOT NULL DEFAULT 0",
	],
	// Whether sponsors can see an ad on the website while they still type it, and on which page.
	["ALTER TABLE sites ADD COLUMN tries INTEGER NOT NULL DEFAULT 1", "ALTER TABLE sites ADD COLUMN try_page TEXT NOT NULL DEFAULT ''"],
	// What is used of a Cloudflare plan (usage.ts): how many questions there were and what they read, how many messages about ads, and by day what each part of the server used.
	[
		"ALTER TABLE requests ADD COLUMN trips INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE requests ADD COLUMN looked INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE totals ADD COLUMN messages INTEGER NOT NULL DEFAULT 0",
		`CREATE TABLE IF NOT EXISTS usage (
			day TEXT NOT NULL,
			what TEXT NOT NULL,
			requests INTEGER NOT NULL DEFAULT 0,
			written INTEGER NOT NULL DEFAULT 0,
			read INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, what)
		) WITHOUT ROWID`,
	],
	// How many of a day's served showings came from networks of hosting companies (networks.ts). Never which network.
	["ALTER TABLE totals ADD COLUMN hosted INTEGER NOT NULL DEFAULT 0"],
	// Who an email came back from after it was sent, and why, one to a line (returned.ts).
	["ALTER TABLE letters ADD COLUMN returned TEXT NOT NULL DEFAULT ''"],
	// Used tokens, several to a row (tokens.ts), because forgetting each row is billed. The name begins with when the row did.
	[
		`CREATE TABLE IF NOT EXISTS used_together (
			name TEXT PRIMARY KEY,
			tokens TEXT NOT NULL
		) WITHOUT ROWID`,
	],
	// What the daily look found wrong with an ad that runs, as JSON (found.ts), and when its next turn is.
	["ALTER TABLE creatives ADD COLUMN found TEXT NOT NULL DEFAULT ''", "ALTER TABLE creatives ADD COLUMN look_next INTEGER NOT NULL DEFAULT 0"],
	// Whether an ad whose link is dead is paused on the site. Off, because it can stop what a sponsor paid for.
	["ALTER TABLE sites ADD COLUMN stops INTEGER NOT NULL DEFAULT 0"],
	// 0.86.0: a flight can be for some regions and cities, languages, ways to get to the page, and readers who ask for less data, and its hours can be the reader's own.
	["regions", "cities", "languages", "sources", "data", "clock"].map((name) => `ALTER TABLE flights ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`),
	// How often a placement was asked for an ad on each of its site's listed pages, about, by day (traffic.ts). A page is first here, because it is read by page.
	[
		`CREATE TABLE IF NOT EXISTS page_totals (
			placement_id INTEGER NOT NULL,
			page TEXT NOT NULL,
			day TEXT NOT NULL,
			times INTEGER NOT NULL,
			PRIMARY KEY (placement_id, page, day)
		) WITHOUT ROWID`,
	],
	// 0.87.0: what came of the clicks (outcomes.ts). Where an order's sponsor reports sales, and what they reported. What a site's own ads can lead to, and how often they did.
	[
		"CREATE TABLE IF NOT EXISTS tellers (order_id INTEGER PRIMARY KEY, address TEXT NOT NULL UNIQUE, secret TEXT NOT NULL)",
		"CREATE TABLE IF NOT EXISTS sales (order_id INTEGER NOT NULL, what TEXT NOT NULL, day TEXT NOT NULL, times INTEGER NOT NULL, PRIMARY KEY (order_id, what, day)) WITHOUT ROWID",
		"ALTER TABLE sites ADD COLUMN goals TEXT NOT NULL DEFAULT ''",
		`CREATE TABLE IF NOT EXISTS reached (
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			goal TEXT NOT NULL,
			day TEXT NOT NULL,
			times INTEGER NOT NULL,
			PRIMARY KEY (flight_id, creative_id, goal, day)
		) WITHOUT ROWID`,
	],
	// 0.88.0: numbers an operator adds to an order's results (figures.ts), and public pages of orders that are over.
	[
		`CREATE TABLE IF NOT EXISTS order_figures (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			order_id INTEGER NOT NULL,
			name TEXT NOT NULL,
			number REAL NOT NULL,
			starts TEXT NOT NULL,
			ends TEXT NOT NULL,
			source TEXT NOT NULL
		)`,
		"CREATE INDEX IF NOT EXISTS order_figures_order ON order_figures (order_id)",
		// The public page of an order that is over (showcase.ts): only asked for while `at` is 0.
		`CREATE TABLE IF NOT EXISTS showcases (
			order_id INTEGER PRIMARY KEY,
			key TEXT NOT NULL UNIQUE,
			words TEXT NOT NULL DEFAULT '',
			name TEXT NOT NULL DEFAULT '',
			hash TEXT NOT NULL DEFAULT '',
			at INTEGER NOT NULL DEFAULT 0
		)`,
	],
	// 0.89.0: how someone left a list, under a name (views.ts). `person` is EmDash's ID of whose it is, or empty for everyone's.
	[
		`CREATE TABLE IF NOT EXISTS views (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			list TEXT NOT NULL,
			name TEXT NOT NULL,
			person TEXT NOT NULL DEFAULT '',
			made_by TEXT NOT NULL,
			given TEXT NOT NULL,
			columns TEXT NOT NULL,
			at INTEGER NOT NULL
		)`,
	],
	// 0.89.0: tags, and fields of the operator's own (labels.ts). The tags in use are found without reading every record.
	["sponsors", "orders", "creatives"].flatMap((table) => [
		`ALTER TABLE ${table} ADD COLUMN labels TEXT NOT NULL DEFAULT ''`,
		`ALTER TABLE ${table} ADD COLUMN facts TEXT NOT NULL DEFAULT ''`,
		`CREATE INDEX IF NOT EXISTS ${table}_labels ON ${table} (labels) WHERE labels <> ''`,
	]),
	// 0.90.0: notes the people here leave each other (notes.ts), an alert for one person, and what each of them changed (activity.ts).
	[
		`CREATE TABLE IF NOT EXISTS notes (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			at INTEGER NOT NULL,
			actor TEXT NOT NULL,
			record TEXT NOT NULL,
			record_id INTEGER NOT NULL,
			text TEXT NOT NULL,
			person TEXT NOT NULL DEFAULT '',
			address TEXT NOT NULL DEFAULT '',
			done INTEGER NOT NULL DEFAULT 0
		)`,
		"CREATE INDEX IF NOT EXISTS notes_record ON notes (record, record_id)",
		"CREATE INDEX IF NOT EXISTS notes_person ON notes (person) WHERE person <> '' AND done = 0",
		"ALTER TABLE alerts ADD COLUMN person TEXT NOT NULL DEFAULT ''",
		"CREATE INDEX IF NOT EXISTS changes_actor ON changes (actor)",
	],
	// 0.90.0: what the next package, ad, terms or email starts from (templates.ts).
	[
		`CREATE TABLE IF NOT EXISTS templates (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			kind TEXT NOT NULL,
			name TEXT NOT NULL,
			words TEXT NOT NULL,
			at INTEGER NOT NULL,
			actor TEXT NOT NULL,
			waits INTEGER NOT NULL DEFAULT 0
		)`,
	],
	// 0.91.0: a site's own CSS on the pages sponsors see, and whether it is used (styles.ts).
	["ALTER TABLE sites ADD COLUMN styles TEXT NOT NULL DEFAULT ''", "ALTER TABLE sites ADD COLUMN styled INTEGER NOT NULL DEFAULT 1"],
	// 0.91.0: a site's own address on this server, as its host (own.ts).
	["ALTER TABLE sites ADD COLUMN address TEXT NOT NULL DEFAULT ''"],
	// 0.92.0: an order for a political ad, what its public notice says, and the last part of that page's address (political.ts).
	[
		"ALTER TABLE orders ADD COLUMN political INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN notice TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE orders ADD COLUMN notice_key TEXT NOT NULL DEFAULT ''",
	],
	// 0.93.0: the language of a site's pages and emails for sponsors (words.ts).
	["ALTER TABLE sites ADD COLUMN language TEXT NOT NULL DEFAULT 'en'"],
	// 0.94.0: channels, which were taken out in 0.95.0. Nothing reads these any more. They stay, because a server that ran 0.94.0 has them.
	[
		`CREATE TABLE IF NOT EXISTS channels (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			site_id INTEGER NOT NULL,
			name TEXT NOT NULL,
			kind TEXT NOT NULL,
			weekdays TEXT NOT NULL DEFAULT '',
			dates TEXT NOT NULL DEFAULT '',
			spots INTEGER NOT NULL DEFAULT 1,
			enabled INTEGER NOT NULL DEFAULT 1
		)`,
		"ALTER TABLE mentions ADD COLUMN channel_id INTEGER NOT NULL DEFAULT 0",
		"CREATE INDEX IF NOT EXISTS mentions_channel ON mentions (channel_id, day) WHERE channel_id <> 0",
		"ALTER TABLE packages ADD COLUMN channels TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE sponsor_requests ADD COLUMN dates TEXT NOT NULL DEFAULT ''",
	],
	// 0.96.0: ads in emails (mail.ts). How the readers of an email were split between the ads when it was first opened,
	// which ad a reader got instead once that changed, for 30 days, and what its pictures and links did.
	[
		`CREATE TABLE IF NOT EXISTS emails (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			placement_id INTEGER NOT NULL,
			code TEXT NOT NULL,
			day TEXT NOT NULL,
			split TEXT NOT NULL,
			moved INTEGER NOT NULL DEFAULT 0,
			at INTEGER NOT NULL
		)`,
		"CREATE UNIQUE INDEX IF NOT EXISTS emails_code ON emails (placement_id, code)",
		"CREATE INDEX IF NOT EXISTS emails_day ON emails (placement_id, day)",
		`CREATE TABLE IF NOT EXISTS email_marks (
			email_id INTEGER NOT NULL,
			mark TEXT NOT NULL,
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			PRIMARY KEY (email_id, mark)
		) WITHOUT ROWID`,
		`CREATE TABLE IF NOT EXISTS email_totals (
			day TEXT NOT NULL,
			placement_id INTEGER NOT NULL,
			flight_id INTEGER NOT NULL,
			creative_id INTEGER NOT NULL,
			loads INTEGER NOT NULL DEFAULT 0,
			ahead INTEGER NOT NULL DEFAULT 0,
			unnamed INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			automatic INTEGER NOT NULL DEFAULT 0,
			PRIMARY KEY (day, placement_id, flight_id, creative_id)
		) WITHOUT ROWID`,
	],
	// 0.98.0: the keys of other programs (api.ts). Only a hash is kept of each.
	[
		`CREATE TABLE IF NOT EXISTS api_keys (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			hash TEXT NOT NULL UNIQUE,
			may TEXT NOT NULL,
			sites TEXT NOT NULL DEFAULT '',
			people INTEGER NOT NULL DEFAULT 0,
			most INTEGER NOT NULL,
			day TEXT NOT NULL DEFAULT '',
			calls INTEGER NOT NULL DEFAULT 0,
			enabled INTEGER NOT NULL DEFAULT 1,
			used INTEGER NOT NULL DEFAULT 0
		)`,
	],
	// 0.99.10: what was decided for a flight with a goal and isn't served yet, for some minutes (drawn.ts).
	[
		"CREATE TABLE IF NOT EXISTS drawn (flight_id INTEGER NOT NULL, minute INTEGER NOT NULL, so INTEGER NOT NULL, PRIMARY KEY (flight_id, minute)) WITHOUT ROWID",
	],
	// 0.99.12: the messages of sponsors' systems that came with an ID, scrambled, so that one that comes again counts once (outcomes.ts).
	[
		"CREATE TABLE IF NOT EXISTS told_sales (order_id INTEGER NOT NULL, mark TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (order_id, mark)) WITHOUT ROWID",
		"CREATE INDEX IF NOT EXISTS told_sales_at ON told_sales (at)",
	],
	// 0.99.13: what a change moved, as data beside its sentence (moved.ts).
	["ALTER TABLE changes ADD COLUMN moved TEXT NOT NULL DEFAULT ''"],
	// 0.99.14: a sponsor's name as it is compared (same.ts), so that nobody reads every sponsor to find one.
	["ALTER TABLE sponsors ADD COLUMN name_key TEXT NOT NULL DEFAULT ''", "CREATE INDEX sponsors_by_key ON sponsors (name_key)"],
	// 0.99.15: how many answers failed in each hour (failed.ts).
	["CREATE TABLE IF NOT EXISTS failures (hour INTEGER PRIMARY KEY, ads INTEGER NOT NULL, pages INTEGER NOT NULL, told INTEGER NOT NULL DEFAULT 0)"],
	// 0.100.3: and how many of them in the admin or to an AI app.
	["ALTER TABLE failures ADD COLUMN admin INTEGER NOT NULL DEFAULT 0"],
	// 0.101.0: what AI apps asked for, and what came of it (asked.ts).
	[
		`CREATE TABLE IF NOT EXISTS ai_calls (
			id INTEGER PRIMARY KEY,
			at INTEGER NOT NULL,
			who TEXT NOT NULL,
			app TEXT NOT NULL DEFAULT '',
			ip TEXT NOT NULL DEFAULT '',
			tool TEXT NOT NULL,
			sent TEXT NOT NULL DEFAULT '',
			came TEXT NOT NULL DEFAULT '',
			said TEXT NOT NULL DEFAULT '',
			took INTEGER NOT NULL DEFAULT 0
		)`,
	],
	// 0.102.0: the picture that shows where a site's public pages are shared, by its key.
	["ALTER TABLE sites ADD COLUMN share_image TEXT NOT NULL DEFAULT ''"],
	// 0.103.0: packages and bookings on several websites (reach.ts, network.ts). The kind of ad a package sells on the entire network, or empty;
	// which placements are a part of it; and for an order: whether it runs there too, the placements it was put in so far, and the flights it got later.
	[
		"ALTER TABLE packages ADD COLUMN network TEXT NOT NULL DEFAULT ''",
		"ALTER TABLE placements ADD COLUMN network INTEGER NOT NULL DEFAULT 1",
		"ALTER TABLE sponsor_requests ADD COLUMN network INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN network INTEGER NOT NULL DEFAULT 0",
		"ALTER TABLE orders ADD COLUMN placed TEXT NOT NULL DEFAULT ''",
		"CREATE INDEX IF NOT EXISTS orders_network ON orders (network) WHERE network = 1",
		"ALTER TABLE flights ADD COLUMN joined INTEGER NOT NULL DEFAULT 0",
	],
	// 0.104.0: which networks a placement's showings came from in each hour of the last two weeks and how they went, and what was flagged for it (judged.ts).
	// `sites.ceiling`, a day's limit that this replaces, is read by nothing any more.
	[
		"CREATE TABLE IF NOT EXISTS crowds (placement_id INTEGER NOT NULL, hour INTEGER NOT NULL, came INTEGER NOT NULL, crowd TEXT NOT NULL, PRIMARY KEY (placement_id, hour)) WITHOUT ROWID",
		"CREATE TABLE IF NOT EXISTS crowd_sums (placement_id INTEGER PRIMARY KEY, hour INTEGER NOT NULL, sums TEXT NOT NULL)",
		`CREATE TABLE IF NOT EXISTS set_aside (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			placement_id INTEGER NOT NULL,
			hour INTEGER NOT NULL,
			networks TEXT NOT NULL,
			came INTEGER NOT NULL,
			usual INTEGER NOT NULL,
			served INTEGER NOT NULL,
			seen INTEGER NOT NULL,
			clicks INTEGER NOT NULL,
			crowd TEXT NOT NULL,
			taken TEXT NOT NULL,
			out INTEGER NOT NULL DEFAULT 0,
			back INTEGER NOT NULL DEFAULT 0,
			why TEXT NOT NULL DEFAULT '',
			auto INTEGER NOT NULL DEFAULT 0
		)`,
		// What the operator chose about whose views count: for every site at 0, and for one that has its own (rules.ts).
		"CREATE TABLE IF NOT EXISTS traffic_rules (site_id INTEGER PRIMARY KEY, rules TEXT NOT NULL)",
		"CREATE INDEX IF NOT EXISTS set_aside_hour ON set_aside (hour)",
	],
	// 0.107.0: an email with placements of its own is kept beside the sites, because everything that names a site names one the same way.
	// `sold_with` is the site whose terms, invoices and page for sponsors it shares, or 0 for one that has its own.
	["ALTER TABLE sites ADD COLUMN channel TEXT NOT NULL DEFAULT 'web'", "ALTER TABLE sites ADD COLUMN sold_with INTEGER NOT NULL DEFAULT 0"],
	// 0.108.0: what is sold on the web and in emails together can have a price for its part in emails, and a request for it brings a picture for the emails too (EmailAd in pictures.ts).
	[
		...["packages", "sponsor_requests"].map((table) => `ALTER TABLE ${table} ADD COLUMN email_price INTEGER`),
		"ALTER TABLE sponsor_requests ADD COLUMN email_ad TEXT NOT NULL DEFAULT ''",
	],
	// 0.110.0: who stepped aside in an email when it was first opened (letter.ts), as JSON. Empty is nobody.
	["ALTER TABLE emails ADD COLUMN aside TEXT NOT NULL DEFAULT ''"],
	// 0.112.0: what a sponsor who says yes to a proposal gets (Offered in proposals.ts), as JSON, and when they did, in seconds. One from before can't be accepted on its page.
	["ALTER TABLE proposals ADD COLUMN offer TEXT NOT NULL DEFAULT ''", "ALTER TABLE proposals ADD COLUMN accepted INTEGER NOT NULL DEFAULT 0"],
	// 0.112.0: how often a site's page for sponsors and its media kit were opened on a day, UTC, and how often somebody began the form (visits.ts). Totals, which name nobody.
	[
		"CREATE TABLE IF NOT EXISTS page_visits (site_id INTEGER NOT NULL, page TEXT NOT NULL, day TEXT NOT NULL, opened INTEGER NOT NULL DEFAULT 0, begun INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (site_id, page, day)) WITHOUT ROWID",
	],
	// 0.113.0: how far the operator got with a prospect, one of PITCHED (deals.ts). Empty is one from before: stepOf() works it out.
	["ALTER TABLE prospects ADD COLUMN step TEXT NOT NULL DEFAULT ''"],
];

/** What a started Worker keeps: what `meta` said, once the tables are there. */
const started = new WeakMap<D1Database, Meta>();

/**
 * Bring the database up to date and return what `meta` says, with the secret tokens are signed with.
 * Costs one read when a Worker starts, and nothing after. Requests that come during that read make
 * their own: one that waited for another's would never be answered if that reader left.
 */
export async function ready(db: D1Database): Promise<Meta> {
	const before = started.get(db);
	if (before) return before;
	const meta = await start(db);
	// Another one may have been first. Everyone goes by the same.
	const first = started.get(db) ?? meta;
	started.set(db, first);
	return first;
}

async function start(db: D1Database): Promise<Meta> {
	// One trip on a server that runs already, because a reader may be waiting. Only a new database has no table to read.
	const meta = await readMeta(db).catch(async () => {
		await db.prepare("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)").run();
		return readMeta(db);
	});
	const version = Number(meta.values.version ?? 0);
	if (version >= MIGRATIONS.length && meta.values.secret) return meta;

	const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
	const steps = [
		...MIGRATIONS.slice(version)
			.flat()
			.map((sql) => db.prepare(sql)),
		// The first Worker to get here sets the secret; every other one reads it.
		db.prepare("INSERT INTO meta (key, value) VALUES ('secret', ?) ON CONFLICT DO NOTHING").bind(secret),
		// What sponsors' names for readers' browsers are made with (key.ts). It is never replaced.
		db.prepare("INSERT INTO meta (key, value) VALUES ('hide', lower(hex(randomblob(32)))) ON CONFLICT DO NOTHING"),
		db
			.prepare(
				"INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT (key) DO UPDATE SET value = MAX(CAST(value AS INTEGER), CAST(excluded.value AS INTEGER))",
			)
			.bind(String(MIGRATIONS.length)),
	];
	try {
		await db.batch(steps);
	} catch (error) {
		// Two Workers can start at once, and a column can only be added once.
		// The batch is all or nothing, so the second finds the first one's work.
		if (Number((await readMeta(db)).values.version ?? 0) < MIGRATIONS.length) throw error;
	}
	const made = await readMeta(db);
	if (!made.values.secret) throw new Error("The Flight database has no token secret.");
	return made;
}

/** What a started Worker read from `meta`, and when it began to by its own clock, in seconds. */
export interface Meta {
	values: Record<string, string>;
	at: number;
}

async function readMeta(db: D1Database): Promise<Meta> {
	const at = Date.now() / 1000;
	const { results } = await db.prepare("SELECT key, value FROM meta").all<{ key: string; value: string }>();
	return { values: Object.fromEntries(results.map((row) => [row.key, row.value])), at };
}
