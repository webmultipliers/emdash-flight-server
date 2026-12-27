# Backing up and moving a server

Your sponsors' orders, what they paid and every count are on your own Flight server, and nowhere else. One press puts all of it in a file that you keep. Nothing does it for you, so download one now and then, and before anything big, such as an update or a move.

Only an administrator can do it, in the admin under **Server**, **Backup**. In the file is every site, sponsor, order, ad, payment, request and count, the change log, the private links, the HTML ads with their files, the films and recordings that ads play, and the pictures, also those sponsors sent with requests that wait. It is a .zip of plain JSON and pictures, so you can read it without this software.

**Keep the file to yourself.** It holds your sponsors' contact details, and the addresses of their private pages open without a password.

**A new server takes a file of up to 50 MB.** The Backup screen says how large yours is, and [Limits](#limits) what to do when it is too big.

## What isn't in it

A backup has your records. It doesn't have who can sign in, or any secret. You set these up again on a new server:

- **People's accounts**, their sign-ins and their connected apps. [Invite them again](admin.md#letting-others-in) on the new server, and choose their jobs again.
- **What lets sponsors sign in**. Their [accounts](bookings.md#let-a-sponsor-or-an-agency-sign-in) and the sponsors they are for are in the file, their passkeys aren't. Make each one a new link on the new server.
- **The key to your Stripe account**. Connect it again on the new server, so that sponsors can pay there. What was paid is in the file.
- **Connections** to other tools, because their keys are secrets. Add them again on the new server.
- **The keys of [your own programs](api.md).** The server never keeps a key, so make new ones there.
- **The addresses and secrets sponsors report sales with.** Turn them on again on each order. What was reported is in the file.
- **Settings in Cloudflare**, such as the domain, `EMAIL_FROM`, `EMAIL_QUEUE` and the setup code.
- **The secret that proves an ad came from your server.** The new server makes its own. An ad that is open on someone's page while you move isn't counted.
- **The names of sponsors that readers' browsers remember.** A sponsor a reader chose not to see shows to them again on the new server, until they hide it again.
- **The secret that gives each reader of [an email](email-ads.md) their ad.** The new server makes its own, so somebody who opens an old email again can see another sponsor's ad in it.
- Emails that wait to be sent, and links to choose an ad's spot that haven't been approved.

## Making a server from a backup

A backup can only become a server that has nothing in it, so it never writes over anything.

1. Set up a new server, as [the guide](start.md#1-make-your-server) says, with the same version as the backup or a newer one. Make your sign-in, and add nothing.
2. Open **Server**, **Backup**, then **Choose a backup**. Pick the file and press **Restore it**. It is all of the records or none: if something goes wrong, try again.
3. Look at Orders and Reports. Then add what [isn't in the file](#what-isnt-in-it) again.
4. If the address is a new one, copy each site's script to your website again. Until then your website still asks the old server. Sponsors' private links have the new address too, so send them again, unless you move your domain to the new server.
5. Turn the old server off only when the new one counts. While both run, the old one keeps counts the new one won't have.

If you wrote [invoices](accounting.md#invoices) after the backup was made, set **the next number** on the site's form past the last one before you write another, or two would have the same number.

Restore only a file you downloaded yourself. It decides what your websites show.

## Try it once before you need it

The day a server is gone is a bad day to find out how this works. Make a second server, restore your file on it, and look whether your orders and reports are there. Turn off nothing, change nothing on your websites, and delete the second server afterwards. It has your sponsors' details in it.

Two servers in one Cloudflare account need [different names](../README.md#if-something-goes-wrong). Don't turn emails on there: it knows your sponsors' addresses.

## Limits

A new server takes a file of up to 50 MB, of which up to 20 MB are records, because Cloudflare gives it little memory and records need more of it than pictures. A year of ads is usually a few MB, and pictures are most of the rest. The Backup screen says how big the last file was that you downloaded, or before the first one, what the pictures and files come to. It warns you when a file is too big to make a server from. Such a file is still whole, and any program opens it.

If yours is too big, delete pictures no ad uses from the media library and download it again. If it is still too large, [open an issue](https://github.com/webmultipliers/emdash-flight-server/issues).

## Going back a few hours

For a mistake on a server that still runs, a backup isn't the way. Cloudflare keeps every change to your databases for 30 days on the Workers Paid plan and 7 days on the free plan: see [The data](updating.md#the-data). It doesn't keep pictures you deleted, or a server you deleted. For those you need a file.

## What next

- [Updating](updating.md) says how to go back to an earlier version, which needs no backup.
- [Bringing your bookings here](importing.md) is for records from another program.
- [Your own domain](own-domain.md) lets the address move with you.
