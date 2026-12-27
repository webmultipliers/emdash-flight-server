# Ghost and EmDash

If you write on Ghost, you can show your sponsors' ads by pasting one piece of code into Ghost's settings. On a website made with EmDash you change two files. This page has both, step by step.

For WordPress there is [another page](wordpress.md), and any other website that takes a script works [as in the first guide](start.md#2-connect-your-website).

First tell the ad server about your website and a place for an ad, which it calls a **placement**: the **Overview** asks for both. Copy the script's address there. It ends in `/flight.js`.

## Ghost

Tried on December 24, 2026, with Ghost 6.85.1 and its default theme, Source 1.7.7, on a fresh installation.

1. In Ghost's admin, open **Settings**. Under **Advanced**, find **Code injection** and press **Open**.
2. Paste this under **Site header**, with your own address in the last line, and press **Save**:

```html
<script>
	// Tells the ad server a post's tags, from the words Ghost's themes put on the page.
	window.flight = window.flight || { cmd: [] };
	flight.cmd.push( () => {
		const tags = [ ...document.body.classList ].filter( ( one ) => /^tag-[a-z0-9]/.test( one ) );
		flight.setConfig( { targeting: { tag: tags.map( ( one ) => one.slice( 4 ) ) } } );
	} );
</script>
<script async referrerpolicy="no-referrer" src="https://sponsors.example.com/example-magazine/flight.js"></script>
```

If you don't want to sell ads by tag, the last line is enough.

### Choose where the ad goes in Ghost

Any of these works:

- **By clicking.** On the Overview, press **Choose the spot** and click on your page. Nothing changes in Ghost. See [Choose the ad's spot](start.md#3-choose-the-ads-spot).
- **In every post, after a paragraph.** On the placement's screen, under **Settings**, open **Where it goes** and enter `.gh-content` under **Element it goes next to**, and choose **Inside it, after paragraph 3** or another one. A short post gets no ad. That is the name in Ghost's own themes. Another theme can have another.
- **In one post.** Type `/html` in the editor, choose the HTML card, and paste the slot from the placement's screen, such as `<div data-flight="in-the-article"></div>`. Set the card's visibility to the web only: a newsletter can't run the script.

### Show members no ads

Readers who pay you may not want ads. This needs one line in your theme, because Code injection can't ask who is signed in. In `default.hbs`, above `{{ghost_head}}`:

```handlebars
{{#if @member.paid}}<meta name="flight-ads" content="off">{{/if}}
```

Those who pay you then see no ads. With `@member` instead of `@member.paid`, nobody who is signed in does. The line is from Ghost's own guide to themes, and wasn't tried on a running Ghost. [What the script then does](implementation.md#show-members-no-ads).

## EmDash

Tried on December 24, 2026, with EmDash 1.8.0 and its blog template, on a fresh installation. Here you change two files of your website. This is about a website made with EmDash, not about the ad server, which has no pages of its own to put ads on.

1. In `src/layouts/Base.astro`, let the layout know a post's tags. Add this to `Props`:

```ts
	/** The slugs of its tags, for ads that are for some posts only */
	tags?: string[];
```

   and `tags = [],` to the list that ends in `} = Astro.props;`.

2. In the same file, add this right after `<EmDashHead page={pageCtx} />`, with your own address:

```astro
{tags.length > 0 && <meta name="flight-targeting" content={tags.map((slug) => `tag:${slug}`).join(" ")} />}
<script is:inline async referrerpolicy="no-referrer" src="https://sponsors.example.com/example-magazine/flight.js"></script>
```

3. In `src/pages/posts/[slug].astro`, give the layout the tags. That page has them already:

```astro
<Base
	tags={tags.map((tag) => tag.slug)}
```

If you don't want to sell ads by tag, only the script's line in step 2 is needed. Another template has its layout in a file of another name: the script goes in the one with `<head>`.

### Choose where the ad goes in EmDash

Click on your page, as with Ghost, or use one of these ways:

- **In every post, after a paragraph.** On the placement's screen, under **Settings**, open **Where it goes** and enter `[data-post-content]` under **Element it goes next to**, and choose a paragraph under **Where**.
- **Anywhere in a layout or page.** Put the slot there, such as `<div data-flight="article-sidebar"></div>`.

## Sell a tag

A sponsor may want only the readers of one subject. If your posts have tags, you can sell one.

1. In the ad server, open **Inventory**, **Sites**, then your website. Under **Settings**, **Ads on the site**, **Pages, topics and words**, add a line with `tag:` and the tag's slug, then a name: `tag:recipes Recipes`.
2. Open the sponsor's flight, their ad in its place, under **Delivery**, **Flights**, then **Pages, readers and hours**, and tick it.

The ad then shows only on posts with that tag. **Test a request**, under **Delivery**, shows why an ad wins or loses on a page.

## Check that it works

On the Overview, **Check this page** says what is missing. When an ad doesn't show, first turn off your ad blocker for your website, then look at the browser's console: the script says there when your domain isn't one of the site's.

## What next

- [Selling to sponsors](selling.md) has packages, prices and the page where sponsors book.
- [Ads in your emails](email-ads.md) works in Ghost's newsletters, with a picture.
- [For developers](implementation.md) has everything else a page can do.
