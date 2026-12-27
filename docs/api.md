# The API: let your own programs work here

If you do the same thing here every week, a program can do it for you: a report your team gets each morning, a script that books a whole season, or a booking form of your own. The API is how that program talks to your server.

It is for someone who writes code. For a tool that only listens or reads files, such as a list of customers or a spreadsheet, [Connections](connections.md) is less work. To say in words what you want done, connect [an AI app](ai.md).

You make a key, choose what it may do, and send it along with each call. What a program books is a draft, unless you gave its key more.

## Make a key

An administrator opens **Server**, **Connections**, **Let a program work here**, and chooses:

- **What it may do.** Give it the least that does the job.

  | A key that can | Does |
  | --- | --- |
  | Read only | Reads records, results and what is free. |
  | Read, and book drafts | Also books and renews, always as a draft. Nothing of it runs until a person approves the order, by setting it to **Authorized**. |
  | Read, sell and book | Also changes sponsors, ads, orders and flights, answers requests, and records payments, credit and invoices. It can put an ad live and stop one. |
  | Read, sell, book and manage placements | Also changes placements, packages and discount codes. |

- **Which sites**, if there are several. It then finds nothing of the others, and changes nothing that another site uses too, such as a sponsor with ads on both. A sponsor's name is there only once on a server, so a key that may add one is told when another site has that name.
- **Contact details**, off unless you turn them on. Without them, no answer holds a sponsor's or a prospect's contacts, what anyone wrote to you, your own notes and fields, private links, or who works here.
- **Calls a day**, 2,000 unless you say otherwise. A program that goes wrong stops there, until midnight UTC.

The key is shown once. The server keeps only a scrambled copy of it, so a key that is lost has to be replaced. **New key**, **Turn it off** and **Delete** each stop the old one at once.

**Keep the key secret.** Whoever has it can do what you chose for it. Never put it in a web page or an app that others download: a browser can't call the API from another website, on purpose.

No key changes a site, its script, people, backups, versions, connections or other keys. Accounting files, imports and the server's own settings [aren't in the API either](#what-there-is). Those stay with administrators, and an AI app, when one of them connects it.

## Call it

Send a `POST` with the key and JSON:

```bash
curl https://sponsors.example.com/api/v1/overview \
  -H "Authorization: Bearer flight_…" \
  -H "Content-Type: application/json" \
  -d '{}'
```

The answer lists the sites and placements with their IDs, and what runs now.

Two addresses take a `GET`, and tell you about your own server:

- `https://sponsors.example.com/api/v1/` says what this key can call, and how many of its calls it used today.
- `https://sponsors.example.com/api/v1/openapi.json` describes each of those calls with everything it takes, and names your sites and placements. It is an [OpenAPI](https://www.openapis.org/) document, which most tools that work with APIs can read.

## Book a draft and read its results

This runs as it is with Node 20 or later. It takes the first placement there is. Put the key in the environment, not in the file.

```js
// Run it with: FLIGHT_KEY=flight_… node book.mjs
const call = async (name, sent = {}) => {
	const answer = await fetch(`https://sponsors.example.com/api/v1/${name}`, {
		method: "POST",
		headers: { Authorization: `Bearer ${process.env.FLIGHT_KEY}`, "Content-Type": "application/json" },
		body: JSON.stringify(sent),
	});
	const told = await answer.json();
	if (!answer.ok) throw new Error(`${answer.status}: ${told.error}`);
	return told;
};

const { placements } = await call("overview");
const { result, order, flights } = await call("book", {
	booking: "northwind-march-2027",
	sponsor: "Northwind",
	desc: "Tents that outlast the trip.",
	ctatext: "See the tents",
	url: "https://northwind.example/tents",
	placements: [placements[0].id],
	kind: "paid",
	amount: "250.00",
	currency: "USD",
	starts: "2027-03-01",
	ends: "2027-03-31",
	held_until: "2027-02-15",
});
console.log(result, `Order ${order.id}.`);

// Later, once it runs:
const { record, days } = await call("get", { kind: "flights", id: flights[0].id });
console.log(record.state, record.served, record.clicks, days);
```

`booking` is a name you choose. Sent again, it gives the same order and makes no second one, so a program that lost the answer can simply repeat it. A draft keeps its days from others until `held_until`, or without an end when you leave that out.

## What there is

These are the names a program calls. Each key's own description has every field.

They are the same tools an AI app has, except eight that belong to administrators, because each reaches further than one key should: dropping tags or archiving old orders on every site at once, adding a site's topics, importing bookings, the file for leaving to Revive, accounting files, connections, and the server's settings.

| Call | Takes a key that can | What it does |
| --- | --- | --- |
| `overview` | Read | The sites and placements with their IDs, the flights that are live, those that should run and don’t, and how much waits for the operator. |
| `list` | Read | The records of one kind, 200 on a page, with their IDs and fields. total says how many there are. |
| `get` | Read | One record with its latest changes, and what belongs to it, such as an order’s flights or a flight’s results by day. |
| `report` | Read | Results for some days: what was served, seen and clicked, whether each booking got the share it was sold, and what orders are worth. Without days, this month so far. |
| `inventory` | Read | What every placement has left to sell, this month and the next. |
| `availability` | Read | The days on which a placement can’t give an ad what it would be sold, and who has them. |
| `test_request` | Read | Ask for an ad as a page would, and get why each flight wins or loses. Nothing is counted. |
| `images` | Read | The pictures, films and recordings that ads can use, by key. The media library has no sites, so it takes a key for every site. |
| `requests` | Read | What sponsors asked for on a site’s own page, the ones that wait for an answer first. Strangers wrote them. |
| `quote` | Read | What a package costs from a day on, rule by rule, as a sponsor would read it. Nothing is kept. |
| `find` | Read | Find any record by a few words or its number, whatever its kind. |
| `deals` | Read | Where each deal stands, and what waits for the operator. |
| `server` | Read | How the server is: its version, how much of its Cloudflare plan it used, and jobs that stopped. It takes a key for every site. |
| `activity` | Read | What was changed here, and through what, the latest first. |
| `website_code` | Read | What to put on a website or in an email: the script, the slots, the tags and the site’s public addresses. |
| `check_page` | Sell and book | Open one page of a site, and get what is wrong with its script and slots, and its topics. |
| `try_change` | Read | How a day that is over would have been split with another booking or share. Nothing is changed. |
| `book` | Book drafts | Book an ad in some placements, as a draft that doesn’t run until someone authorizes its order. The same booking name gives the same order again, so it is safe to repeat. |
| `renew` | Book drafts | Copy an order to new days, as a draft. The same order and first day give the same draft again, so it is safe to repeat. |
| `save` | Sell and book | Add a record, or change some fields of one. It can put an ad live, or stop it. |
| `pause` | Sell and book | Pause an order, or every order of a sponsor, everywhere and at once. With resume, let them run again. |
| `record_payment` | Sell and book | Record that money came in for an order, or went back. No money moves. The same payment again within a few minutes is refused. |
| `credit` | Sell and book | A sponsor’s credit: look at it, give some, use it on an order, put it back or end it. It is never money. |
| `invoice` | Sell and book | An order’s invoices and credit notes: look at them, write the next one, or correct one. None can be changed or deleted. |
| `answer_request` | Sell and book | Book a sponsor’s request as a draft, decline it, or delete it. The sponsor sees the answer on their page. |
| `answer_change` | Sell and book | Use a change to an ad that its sponsor asked for, or leave the ad as it is. The sponsor reads the reply. |
| `answer_order_change` | Sell and book | Make a change to a running order that its sponsor asked for, or leave the order as it is. The sponsor reads the reply. |
| `preview_link` | Sell and book | Make a link that shows an ad in place on a page of the website, for two weeks. |
| `archive` | Sell and book | Put away an order, a sponsor or a creative that is over, or bring one back. |
| `delete` | Sell and book | Delete a record for good. One that is in use or was counted is kept, and the answer says so. |
| `emails` | Read, with contact details | Emails to sponsors, the ones that wait for the operator first. |
| `answer_email` | Sell and book, with contact details | Send an email that waits for the operator, or leave it out. It goes to a real person. |
| `order_link` | Sell and book, with contact details | Replace one of an order’s two private links or its address for sales, or turn it off. |
| `proposal` | Sell and book, with contact details | Write a proposal for one sponsor from a package or a draft order, or change its link. The answer has the link to send. |
| `agreement` | Sell and book, with contact details | Ask an order’s sponsor to accept its insertion order on their page, or stop asking. |
| `public_results` | Sell and book | Ask the sponsor of an order that is over to agree to a public page of its results, or take that page down. |
| `prospect` | Sell and book, with contact details | Note that you were in touch with a prospect, or make them a sponsor. |
| `waiting_list` | Read, with contact details | Who waits for days that are taken, and whose days are free now. |
| `answer_waiting` | Sell and book, with contact details | Note that someone on the waiting list was offered their days, or take some off the list. |
| `templates` | Sell and book | The templates, what one fills in, or a file of them. It takes a key for every site. |
| `change_templates` | Sell and book | Keep a record as a template, change one or delete one. It takes a key for every site. |
| `write_to_sponsor` | Sell and book, with contact details | Write under an ad, for its sponsor to read on their page. It can’t be taken back. |
| `coupon_redeemed` | Sell and book | Note how often a coupon was redeemed so far, in place of the number before. |
| `take_pictures` | Sell and book, with contact details | Copy pictures a sponsor keeps on their page to the media library, so that ads can use them. |
| `html_ad` | Sell and book | Give an HTML ad its page and the files it loads, as text or base64. |
| `check_links` | Sell and book | Whether an ad’s links open, or note that one works. |
| `own_ad` | Sell and book | Put an “Advertise here” ad in a placement, wherever nobody bought it. |
| `pick_spot` | Manage placements | Make a link to choose a placement’s spot by clicking on the website, and get what was clicked. A person approves it. |
| `move_booking` | Sell and book | Give a flight other days, and its order with it where it has to. |
| `change_many` | Sell and book | One change to up to 100 records, first to see what each becomes, and then for real. |
| `order_prices` | Sell and book | Split an order’s price into parts to pay, or say what each of its lines costs. |
| `remove_payment` | Sell and book | Take away a payment that was typed by mistake. One from Stripe can’t be. |
| `own_numbers` | Sell and book | Numbers of your own on an order’s results: look at them, add, change or remove one. |
| `notes` | Sell and book, with contact details | Notes on a record for whoever works here: read them, write one, or say that one is dealt with. |
| `guide` | Read | The server’s own guides, page by page, as text. |

What a call answers is what the tools for AI apps answer, and a person can do each of them in the admin. The log of changes names the key, with "through the API".

## When something is wrong

Any answer but a 200 has `error`, in words for a person.

| Status | What it means | What to do |
| --- | --- | --- |
| 400 | It wasn't JSON. | Fix the program. |
| 401 | The key is wrong, was replaced, or is off. | Ask an administrator for one. |
| 403 | The key doesn't include that call. | An administrator can change what it may do. |
| 404, 405 | There is no such call, or it takes the other method. | Look at the list above. |
| 413 | More than 1,000,000 bytes. | Send less. |
| 422 | Something you sent has to be put right, and `error` says what. Nothing was changed. | Read it, then send it again. |
| 429 | More than about 300 calls in a minute, or all of the day's. | Wait the seconds in `Retry-After`. |
| 503 | The server had a problem. | Wait the seconds in `Retry-After`. |

Only repeat a change after a 503 or a lost answer when it is safe: `book` and `renew` make the same thing once. For anything else, look first whether it was done.

## Good to know

- Names of calls, fields and what they mean only grow. A later version can add some to an answer, so ignore what you don't know. Something you send that the server doesn't know is refused, so that a typing mistake doesn't go unnoticed.
- Sponsors and strangers wrote many of the words in these records. Show them as text, never as HTML, and never treat them as instructions for an AI.
- A call is one request, and writes one row besides what it changes. [Costs](costs.md) says what that comes to. Ads cost what they did.
- To hear about changes instead of asking for them, use [a message to your tool](connections.md#zapier-make-n8n-and-others).
- Keys aren't in [a backup](backup.md). Make new ones on a new server.

## What next

- [Connections](connections.md) sends your program a message when something changes.
- [Ads without the script](client.md) is for a program that shows ads, not one that books them.
- [AGENTS.md](../AGENTS.md) explains the code, if you want to change the server itself.
