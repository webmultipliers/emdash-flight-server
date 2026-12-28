# Emails

Rules that break things when they aren't kept. Where one names a test, that test fails first. The others are held only by whoever reads this.

- Something that needs the operator emails them through `alerting()`, in the batch of what it is about and right after it. A public address never sends an email itself, and an alert repeats no link or address a stranger typed.
- Who at a sponsor gets an email is chosen by `recipients()` (`sending.ts`), from the words in brackets behind each contact. A new kind of email needs its role in `FOR`, or it goes to whoever has none.
- A new job of the trigger goes in `JOBS` (`jobs.ts`), in words for what stops with it, and in `trigger.ts`. It throws when something in it fails, after doing the rest: what it only logs, nobody hears of. Each step of `purge()` runs by itself. Each hourly job has a minute of its own, by its place in `HOURLY`, because the free plan stops a run that takes long.
- `watch.ts` emails once when something starts and once when it is put right, never each hour. A rush of traffic (`rushIn()` in `pulse.ts`) is told once and never put right, and pauses or uncounts nothing by itself.
- An email with ads is a place for ads, under **Inventory**, **Emails**. The emails this server writes to sponsors are letters in the code, and the **Outbox** in the admin.
- A tag in an email that was sent can't be changed, so a placement in an email is found by the email's key and by the key of the website it is sold with (`MAILED` in `decide.ts`), for good.
- An email with ads has no usual hours, so the checks of silence, rush and sight are for websites only. An email's silence is `hushed()` (`hush.ts`), against its own days, and a booking that ends without a load is told by itself.
- What the daily look finds (`look.ts`) is kept with the ad and named by its key (`found.ts`), so it is gone as soon as the ad has something else there. It is a note (`notes` of `standing()`), never a problem that stops the ad, but for one: a link that was dead on `TRIES` tries in a row, on a site that turned `stops` on (`deadProblems()`). Only `broken` is a failed try, never `unsure`, because it can stop what a sponsor paid for. `watch.ts` sends its emails.
- `wanted()` (`letters.ts`) works out every email to a sponsor from the records, and its key keeps it from being written twice. When a site turns emails on, what already happened is skipped. Only results, chosen on an order, go out from a site that hasn't turned them on, and nothing does without an address for replies.
- A letter says it is unsure (`UNSURE`) from when it is taken until its end is written down. One that still says so is never sent again by itself: the operator decides. An alert to the administrators is sent again then.
- The queue that tells which emails came back is there only where `EMAIL_QUEUE` names one, because a deploy can't make it: a new server has to install without. What it brings is untrusted (`returned.ts`), and the other mail server's own words are never shown.
- `store.ts` and the screens take what they need about emails from `sending.ts`, never `letters.ts`, which reads `store.ts` itself.
- The page behind the link that stops results stops them only when its button is pressed: mail services open links by themselves.
