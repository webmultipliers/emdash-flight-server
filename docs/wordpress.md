# WordPress

You can show ads on a WordPress website without writing code or changing your theme. You paste one snippet into a free plugin. It puts the ad server's script on every page, and works with any theme.

For most websites [the short way](start.md#2-connect-your-website) is enough: one line that shows ads. Take the snippet on this page instead, not as well, if you want one of these:

- to sell a category, such as ads on your recipes only. The snippet tells the ad server each page's categories and tags;
- to put an ad in one exact spot with a shortcode, a short word in brackets that WordPress replaces.

**The snippet works only while the plugin that holds it is on.** Turn WPCode off, or delete the snippet, and your ads are gone from every page until it is back.

## Add the snippet

1. In the ad server, open **Inventory**, **Sites**, then your website. Copy the address between the quotes after `src=`. It ends in `/flight.js`.
2. In WordPress, install and activate [WPCode](https://wordpress.org/plugins/insert-headers-and-footers/). It is free. If you already added the script another way, take it out there first.
3. Add a new PHP snippet and paste this. Put your own address in the second line:

```php
// Your website's script address. It is on your website's screen, under Sites.
const FLIGHT_SCRIPT = 'https://sponsors.example.com/example-magazine/flight.js';

// What is sent about a page: a taxonomy in WordPress, and the word for it in the ad server.
const FLIGHT_TERMS = array(
	'category' => 'category',
	'post_tag' => 'tag',
);

// The script on every page, and what the page is about.
add_action( 'wp_head', function () {
	$terms = array();
	if ( is_singular() ) {
		foreach ( array_keys( FLIGHT_TERMS ) as $taxonomy ) {
			$found = get_the_terms( get_queried_object_id(), $taxonomy );
			$terms = array_merge( $terms, is_array( $found ) ? $found : array() );
		}
	} elseif ( is_category() || is_tag() || is_tax() ) {
		$terms = array( get_queried_object() );
	}

	$about = array();
	foreach ( $terms as $term ) {
		$word = FLIGHT_TERMS[ $term->taxonomy ] ?? '';
		if ( $word && preg_match( '/^[a-z0-9][a-z0-9_-]{0,79}$/', $term->slug ) ) {
			$about[] = $word . ':' . $term->slug;
		}
	}

	if ( $about ) {
		printf( '<meta name="flight-targeting" content="%s">' . "\n", esc_attr( implode( ' ', $about ) ) );
	}
	printf( '<script async referrerpolicy="no-referrer" src="%s"></script>' . "\n", esc_url( FLIGHT_SCRIPT ) );
} );

// [flight placement="article-sidebar"] is a spot for an ad.
add_shortcode( 'flight', function ( $given ) {
	$given = shortcode_atts( array( 'placement' => '' ), $given );
	return $given['placement'] && ! is_feed() ? sprintf( '<div data-flight="%s"></div>', esc_attr( $given['placement'] ) ) : '';
} );
```

   If your posts or products are sorted by something else, add a line to `FLIGHT_TERMS`. For WooCommerce's product categories it is `'product_cat' => 'category',`. The word on the right is yours: lowercase letters, digits and dashes, at most 20, starting with a letter.

4. Set the snippet to run everywhere, turn it on and save.
5. If you use a caching plugin, clear its cache.

It also works in a child theme's `functions.php`, or in a file of its own in `wp-content/mu-plugins` with `<?php` as its first line.

## Choose where ads go

The easiest way is to click on the spot: the placement's screen in the ad server makes a link for that, and nothing changes in WordPress. See [Choose the ad's spot](start.md#3-choose-the-ads-spot).

Or put a Shortcode block where the ad goes, in a post, a widget area or a template. A **placement** is what the ad server calls a place for an ad, and its key is the short name on its screen:

```
[flight placement="article-sidebar"]
```

A spot with nothing booked closes, and isn't in your feed.

## Show members no ads

If people pay you to read, they may not want ads. Add this to the end of the snippet, and nobody who is signed in sees an ad:

```php
// No ads for anyone who is signed in.
add_action( 'wp_head', function () {
	if ( is_user_logged_in() ) {
		echo '<meta name="flight-ads" content="off">' . "\n";
	}
} );
```

That is you too: look at your website in a private window to see its ads. If only some accounts pay, ask for their role instead: `in_array( 'subscriber', wp_get_current_user()->roles, true )`, with the role your membership plugin gives them.

The page says it, so a caching plugin must not give a member's page to others. Most don't cache pages for people who are signed in.

## Sell a category

A maker of baking tins cares about your recipes, not your news. So you can sell the recipes alone.

1. In the ad server, open **Inventory**, **Sites**, then your website. Under **Settings**, **Ads on the site**, **Pages, topics and words**, add a line with `category:` and the category's slug, then a name: `category:recipes Recipes`. For a tag it is `tag:`. The slug is on the category's screen in WordPress.
2. Open the sponsor's flight, their ad in its place, under **Delivery**, **Flights**, then **Pages, readers and hours**, and tick it.

The ad then shows only on that category's own page and on the posts in it, wherever its placement has a spot there. A post in a subcategory counts only for the categories it is in. A slug with letters outside `a` to `z`, such as Japanese ones, is left out: give that category a slug in plain letters to sell it. If you change a slug later, add a line for the new one and tick it on the flights.

An ad for a category is chosen by what the page is about, and not by who reads it. [Consent](consent.md#what-each-kind-of-ad-uses) has what each kind of ad uses, and [Privacy](privacy.md#your-readers) what the server is told.

## What next

- [Check that it works](start.md) on the Overview, then sell the first ad.
- [Selling to sponsors](selling.md) has packages, prices and the page where they book.
- [For developers](implementation.md) has everything else a page can do.
