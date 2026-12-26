# The API: let your own programs work here

A program of yours can read and change what [Claude](claude.md) can: see what is free, book an ad as a draft, read results. It might be a booking form of your own, a script that books a whole season, or a report your team gets each morning. For a tool that only listens or reads files, such as a CRM or a spreadsheet, [Connections](connections.md) is less work.

This page is for whoever writes that program.

## Make a key

An administrator opens **Server**, **Connections**, **Let a program work here**, and chooses:

- **What it may do.** Give it the least that does the job.

  | A key that can | Does |
  | --- | --- |
  | Read only | Reads records, results and what is free. |
  | Read, and book drafts | Also books and renews, always as a draft. Nothing of it runs until a person authorizes the order. |
  | Read, sell and book | Also changes sponsors, ads, orders and flights, answers requests, and records payments, credit and invoices. It can put an ad live and stop one. |
  | Read, sell, book and manage placements | Also changes placements, packages and discount codes. |

- **Which sites**, if there are several. It then finds nothing of the others, and changes nothing that another site uses too, such as a sponsor with ads on both. A sponsor's name is there only once on a server, so a key that may add one is told when another site has that name.
- **Contact details**, off unless you turn them on. Without them, no answer holds a sponsor's or a prospect's contacts, what anyone wrote to you, your own notes and fields, private links, or who works here.
- **Calls a day**, 2,000 unless you say otherwise. A program that goes wrong stops there, until midnight UTC.

The key is shown once. The server keeps only a scrambled copy of it, so a key that is lost has to be replaced. **New key**, **Turn it off** and **Delete** each stop the old one at once.

**Keep the key secret.** Whoever has it can do what you chose for it. Never put it in a web page or an app that others download: a browser can't call the API from another website, on purpose.

No key changes a site, its script, people, backups, versions, connections or other keys. Those stay with administrators.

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

Each key's own description has every field.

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
| `book` | Book drafts | Book an ad in some placements, as a draft that doesn’t run until someone authorizes its order. The same booking name gives the same order again, so it is safe to repeat. |
| `renew` | Book drafts | Copy an order to new days, as a draft. The same order and first day give the same draft again, so it is safe to repeat. |
| `save` | Sell and book | Add a record, or change some fields of one. It can put an ad live, or stop it. |
| `pause` | Sell and book | Pause an order, or every order of a sponsor, everywhere and at once. With resume, let them run again. |
| `record_payment` | Sell and book | Record that money came in for an order, or went back. No money moves. The same payment again within a few minutes is refused. |
| `credit` | Sell and book | A sponsor’s credit: look at it, give some, use it on an order, put it back or end it. It is never money. |
| `invoice` | Sell and book | An order’s invoices and credit notes: look at them, write the next one, or correct one. None can be changed or deleted. |
| `answer_request` | Sell and book | Book a sponsor’s request as a draft, or decline it. The sponsor sees the answer on their page. |
| `answer_change` | Sell and book | Use a change to an ad that its sponsor asked for, or leave the ad as it is. The sponsor reads the reply. |
| `answer_order_change` | Sell and book | Make a change to a running order that its sponsor asked for, or leave the order as it is. The sponsor reads the reply. |
| `preview_link` | Sell and book | Make a link that shows an ad in place on a page of the website, for two weeks. |
| `archive` | Sell and book | Put away an order, a sponsor or a creative that is over, or bring one back. |
| `delete` | Sell and book | Delete a record for good. One that is in use or was counted is kept, and the answer says so. |
| `emails` | Read, with contact details | Emails to sponsors, the ones that wait for the operator first. |
| `answer_email` | Sell and book, with contact details | Send an email that waits for the operator, or leave it out. It goes to a real person. |
| `order_link` | Sell and book, with contact details | Replace one of an order’s two private links, or turn it off. |

What a call answers is what Claude's tools answer, and a person can do each of them in the admin. The log of changes names the key, with "through the API".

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
