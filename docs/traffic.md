# Traffic quality

A sponsor pays for readers, and not everything that loads your page is one. Flight tells people from programs, leaves out what it knows isn't a reader, and shows you what looks odd, so that both of you can trust the numbers. You decide about the rest.

It works from the first day without any setting. The choices are in the admin under **Server**, **Traffic quality**.

## What never counts

Some visitors say what they are, or come from where no reader sits. They still see your page and its ads, but none of these count:

- **Known bots**, such as search engines.
- **Browsers that say a program runs them**, as those for testing websites do.
- **Hosting companies**, such as Amazon and Google Cloud. Most programs that pretend to be readers run on rented computers. Some VPNs come out of the same networks, so a few readers aren't counted either.
- **The same thing twice.** Each view and each click of an ad counts once, however often it is sent.

You can let hosting companies and such browsers count again under **Visitors**.

## What looks odd is flagged

Other programs call themselves an ordinary browser and load your page thousands of times. A popular article can bring as many readers, so how many came doesn't tell the two apart. Flight has no number of its own that is too many. It looks at where they came from and what they did, and **compares each placement with its own last two weeks**.

Once an hour it looks at the hour before the last one, and asks two things of each network readers come from, such as a phone company's:

1. **Did it bring far more than its part?** A popular article brings readers from everywhere, and every network rises with it. A program runs somewhere, and only that part grows.
2. **Did its views go another way than your readers' do?** How soon each was counted, and whether the ad was seen and clicked.

A flood that comes from everywhere at once is told by the whole hour: far more came than ever, and what came on top all did the same thing. Readers of the same article still each do something else, so they count.

Only when both are so, far beyond anything that placement ever had, are views flagged, and only as many as are over the usual. How much a normal hour goes up and down is measured on your own website, so one that is lively anyway needs more to stand out.

A new placement is compared with the busiest one of the same website until it has a week behind it. The first placement of a website has nothing to be compared with in that week.

## Decide about flagged views

You get an email the first time in a day, one to three hours after they came. Open **Reports**: it lists each hour under **Flagged views**, with where they came from, how many came and how many are usual there.

![Flagged views in Reports: one hour of a placement, with where its views came from, how many came and how many are usual, and the buttons Take out and They're readers](traffic/traffic-flagged.png)

- **Take out** takes them out of the counts and your sponsors' results. You can put them back.
- **They're readers** keeps them, and from then on such readers are some of that placement's own.

**They count until you decide**, unless you chose that they go right away. A sponsor's results say how many views were left out. Only you and your team see where flagged ones came from.

An hour with [far more requests than usual](emails.md#when-traffic-jumps) gets you an email as well, whoever they came from.

## Choose the rules

What you choose holds for every website. With several, the **Overview** tab lists them: open one to give it rules of its own. A change goes for new views, within a minute, and what was counted stays as it is.

![The tab Block and allow of Traffic quality, with fields for blocked addresses, networks, countries and browsers, and for networks that always count](traffic/traffic-page.png)

| Tab | What you choose |
| --- | --- |
| **Visitors** | What becomes of hosting companies, and of browsers that say a program runs them. They see ads and don't count, see no ads, or count like anyone |
| **Block and allow** | Addresses and ranges of them, networks, countries and browsers to block. A blocked visitor sees ads that don't count, or no ads. A network that always counts is never flagged |
| **Flagged views** | Whether the server looks for them, how sure it has to be, whether they wait for you or go right away, and whether you get an email |
| **Limits** | The most views a day of one ad in its placement, the most an hour in a placement or from one network there, and how many seconds pass before a click counts |

### Leave yourself out

Under **Block and allow**, add your own address to **Blocked addresses**. The page says which one you are at. Your team's office goes in the same field.

### Let a company's readers count

If many of your readers use a company's VPN, its views may come from a hosting company. Add that network to **Networks that always count**.

### Set a limit

All limits are empty until you fill them in, and most websites need none. A limit doesn't ask who came: past it, readers are left out too. So look at **Reports** for your busiest hour and day, and stay well above them.

A day's limit leaves out what comes after it. An hour's limit flags what was over it, so you can still say that they were readers.

## See what was left out

The **Overview** tab has how many views counted in the last 30 days and how many didn't, with the reasons. **Reports** has them for the days you choose.

For all of this the server keeps how many views each network brought to a placement in each hour, and how they went, for two weeks. [It keeps no reader's address](privacy.md).

These rules are for ads on websites. [Ads in emails](email-ads.md) and [tracked links](selling.md) tell programs from readers in ways of their own.

## What next

- [Running a booking](bookings.md) has how to check that a sponsor got what they bought.
- [Emails](emails.md) says how to turn on the ones that tell you.
- [Privacy](privacy.md) has all that is kept about readers, with words for your policy.
