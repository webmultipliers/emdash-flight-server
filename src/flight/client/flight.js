/**
 * Flight's script: finds a site's placements, asks what each shows, and draws
 * it: words as text, and pictures from the server. It decides nothing, and is never told what else could have run.
 * It sets no cookies and stores nothing on the reader's device.
 *
 * Served as /<site>/flight.js with the site's own settings written in.
 */
( () => {
	const config = __FLIGHT_CONFIG__;

	/** How long a decision may take before its placements close, in milliseconds. */
	const TIME_LIMIT = 3000;
	/** How long half a message must stay in view to count as seen. */
	const SEEN_AFTER = 1000;
	/** The most placements one request asks about. */
	const MOST = 20;

	/** How long the page must rest after a change before it is looked at again. */
	const REST = 100;
	const MOST_KEYS = 40;

	const EVENTS = [ 'served', 'seen', 'click' ];

	const STYLE = `
		:host { display: block; font: var(--flight-font, inherit); color: var(--flight-color, inherit); }
		.box { padding: var(--flight-padding, 0.75em 1em); border: var(--flight-border, 1px solid currentColor); background: var(--flight-background, transparent); line-height: 1.5; }
		.preview { display: block; margin-bottom: 0.5em; padding: 0.25em 0.5em; background: #ffe08a; color: #000; }
		.label { display: block; font-size: 0.8em; color: var(--flight-label-color, inherit); }
		.ad { display: flex; flex-wrap: wrap; gap: 0.75em 1em; margin-top: 0.25em; }
		.picture { flex: 1 1 10em; max-width: var(--flight-image-width, 20em); }
		.picture img { display: block; width: 100%; height: auto; aspect-ratio: 1.91; object-fit: cover; }
		.words { flex: 2 1 12em; min-width: 0; }
		.words > * { display: block; }
		.icon { width: 1.25em; height: 1.25em; margin-right: 0.4em; object-fit: cover; vertical-align: middle; }
		a { color: var(--flight-link-color, inherit); }
	`;

	/** What each placement shows: {token, creative's element, events, due}. */
	const showings = new Map();
	const waiting = new Set();
	/** Each placement found, and what it is: its name and the keys it was asked about with. */
	const known = new WeakMap();
	/** The elements a placement was already put next to. */
	const anchors = new WeakSet();
	let looking = 0;
	let busy = false;
	let timer = 0;

	/** The keys in a list separated by spaces. */
	const read = ( list ) => list.split( /\s+/ ).filter( Boolean ).slice( 0, MOST_KEYS );

	/** What a page says it is, in its head. */
	const pageKeys = () => read( document.querySelector( 'meta[name="flight-keys"]' )?.content ?? '' );

	/** The width of the window, in the plugin's words. */
	function device() {
		return window.innerWidth < 768 ? 'phone' : window.innerWidth <= 1024 ? 'tablet' : 'desktop';
	}

	/** A placement on a list about something else than its page has keys of its own. */
	function ask( element ) {
		const { flight, flightKeys } = element.dataset;
		return { id: flight, token: showings.get( element )?.token, keys: flightKeys === undefined ? undefined : read( flightKeys ) };
	}

	/** The preview link this page was opened with, taken out of the address so that it isn't shared by accident. */
	function previewToken() {
		const found = /^#flight-preview=([0-9a-f.]+)$/.exec( window.location.hash );
		if ( found ) {
			window.history.replaceState( window.history.state, '', window.location.pathname + window.location.search );
		}
		return found?.[ 1 ];
	}
	const previewing = previewToken();
	let previewed;

	/** What a preview link shows: the same creative in every placement. A link that has ended shows nothing. */
	async function preview( elements ) {
		previewed = previewed ?? fetch( config.server + '/v1/preview', {
			method: 'POST',
			credentials: 'omit',
			cache: 'no-store',
			referrerPolicy: 'no-referrer',
			body: JSON.stringify( { v: 1, site: config.site, token: previewing } ),
		} ).then( ( response ) => response.json() ).catch( () => null );
		const shown = await previewed;
		return shown?.ok === true ? { again: 86400, placements: elements.map( () => ( { format: shown.format, fields: shown.fields } ) ) } : null;
	}

	/** Ask what some placements show, within the time limit. A late answer is no answer. */
	async function decide( elements ) {
		const stop = new AbortController();
		const limit = setTimeout( () => stop.abort(), TIME_LIMIT );
		const others = [ ...showings ].filter( ( [ element ] ) => ! elements.includes( element ) );
		try {
			const response = await fetch( config.server + '/v1/decide', {
				method: 'POST',
				credentials: 'omit',
				cache: 'no-store',
				referrerPolicy: 'no-referrer',
				signal: stop.signal,
				body: JSON.stringify( {
					v: 1,
					site: config.site,
					keys: pageKeys(),
					device: device(),
					placements: elements.map( ask ),
					shown: others.map( ( [ , showing ] ) => showing.token ),
				} ),
			} );
			const answer = await response.json();
			return answer.ok === true && answer.placements.length === elements.length ? answer : null;
		} catch {
			return null;
		} finally {
			clearTimeout( limit );
		}
	}

	/** Send everything that has happened to a showing so far. A preview counts nothing. */
	function count( showing, event ) {
		if ( ! showing.token ) {
			return;
		}
		const known = showing.events.size;
		// A click before the second is up was still seen.
		EVENTS.slice( 0, EVENTS.indexOf( event ) + 1 ).forEach( ( one ) => showing.events.add( one ) );
		if ( showing.events.size === known ) {
			return;
		}
		fetch( config.server + '/v1/count', {
			method: 'POST',
			keepalive: true,
			credentials: 'omit',
			referrerPolicy: 'no-referrer',
			body: JSON.stringify( { v: 1, token: showing.token, events: [ ...showing.events ] } ),
		} ).catch( () => {} );
	}

	/** Watch a message until half of it has been in view, in a visible tab, for one second. */
	function watch( showing ) {
		let visible = false;
		let second = 0;
		const check = () => {
			if ( visible && document.visibilityState === 'visible' ) {
				second = second || setTimeout( done, SEEN_AFTER );
			} else {
				clearTimeout( second );
				second = 0;
			}
		};
		const observer = new IntersectionObserver(
			( entries ) => {
				const { intersectionRect, boundingClientRect } = entries[ entries.length - 1 ];
				// One taller than the screen needs to fill half of the screen.
				const whole = Math.min( boundingClientRect.height, window.innerHeight );
				visible = whole > 0 && intersectionRect.height >= whole / 2;
				check();
			},
			{ threshold: Array.from( { length: 21 }, ( _, step ) => step / 20 ) }
		);
		showing.unwatch = () => {
			clearTimeout( second );
			observer.disconnect();
			document.removeEventListener( 'visibilitychange', check );
		};
		const done = () => {
			showing.unwatch();
			count( showing, 'seen' );
		};
		document.addEventListener( 'visibilitychange', check );
		observer.observe( showing.message );
	}

	function make( tag, text, className ) {
		const element = document.createElement( tag );
		element.textContent = text;
		if ( className ) {
			// A site styles each by its name: flight-message::part(box).
			element.className = className;
			element.setAttribute( 'part', className );
		}
		return element;
	}

	/** A picture from the server. One that can't be loaded leaves the words. */
	function picture( key, alt, onError ) {
		const image = document.createElement( 'img' );
		image.alt = alt;
		image.decoding = 'async';
		image.referrerPolicy = 'no-referrer';
		image.addEventListener( 'error', onError ?? ( () => image.remove() ) );
		image.src = config.server + '/v1/image/' + encodeURIComponent( key );
		return image;
	}

	/** A message's one line: who, what and the link. */
	function textAd( { sponsored, desc }, link ) {
		const line = document.createDocumentFragment();
		line.append( make( 'strong', sponsored, 'sponsor' ), ' ', make( 'span', desc, 'desc' ), ' ', link );
		return line;
	}

	/** The picture beside the words, or above them where there is no room. */
	function imageAd( { sponsored, title, desc, img, alt, icon }, link ) {
		const ad = make( 'div', '', 'ad' );
		// The picture goes where the link does. The keyboard stops only at the link.
		const frame = link.cloneNode();
		frame.className = 'picture';
		frame.setAttribute( 'part', 'picture' );
		frame.tabIndex = -1;
		frame.append( picture( img, alt, () => frame.remove() ) );
		const by = make( 'span', sponsored, 'sponsor' );
		if ( icon ) {
			const mark = picture( icon, '' );
			mark.className = 'icon';
			mark.setAttribute( 'part', 'icon' );
			by.prepend( mark );
		}
		const words = make( 'div', '', 'words' );
		words.append( by, make( 'strong', title, 'title' ), ...( desc ? [ make( 'span', desc, 'desc' ) ] : [] ), link );
		ad.append( frame, words );
		return ad;
	}

	const DRAWN = { text: textAd, image: imageAd };

	/** Draw a message: the label first, every word as text, in styles of its own. */
	function draw( element, { token, format, fields } ) {
		const message = document.createElement( 'flight-message' );
		message.setAttribute( 'role', 'group' );
		message.setAttribute( 'aria-label', config.label );
		const root = message.attachShadow( { mode: 'open' } );
		try {
			// A shared stylesheet works under a strict content security policy.
			const sheet = new CSSStyleSheet();
			sheet.replaceSync( STYLE );
			root.adoptedStyleSheets = [ sheet ];
		} catch {
			root.append( make( 'style', STYLE ) );
		}

		const link = make( 'a', fields.ctatext );
		link.href = fields.url;
		link.setAttribute( 'part', 'link' );
		link.rel = 'sponsored nofollow noopener';
		const box = make( 'div', '', 'box' );
		box.append( make( 'span', config.label, 'label' ), DRAWN[ format ]( fields, link ) );
		root.append( box );
		if ( ! token ) {
			box.prepend( make( 'span', 'Preview: only this link shows it, and nothing is counted.', 'preview' ) );
		}

		const showing = { token, message, events: new Set(), due: 0, unwatch() {} };
		// A click, the keyboard, or the middle button, on the words or the picture.
		for ( const one of root.querySelectorAll( 'a' ) ) {
			one.addEventListener( 'click', () => count( showing, 'click' ) );
			one.addEventListener( 'auxclick', ( event ) => event.button === 1 && count( showing, 'click' ) );
		}

		element.append( message );
		element.hidden = false;
		showings.set( element, showing );
		count( showing, 'served' );
		watch( showing );
		return showing;
	}

	function takeDown( element ) {
		const showing = showings.get( element );
		showing?.unwatch();
		showing?.message.remove();
		showings.delete( element );
	}

	/** Put an answer on the page. */
	function put( elements, answer ) {
		const due = Date.now() + ( answer ? answer.again : 300 ) * 1000;
		elements.forEach( ( element, index ) => {
			const one = answer?.placements[ index ];
			const showing = showings.get( element );
			// No answer about something already shown says nothing new: it stays.
			if ( showing && ( ! one || one.keep ) ) {
				showing.due = due;
				return;
			}
			takeDown( element );
			if ( one?.fields && Object.hasOwn( DRAWN, one.format ) && /^https?:\/\//i.test( one.fields.url ) ) {
				draw( element, one ).due = due;
			} else {
				element.hidden = true;
			}
		} );
		clearTimeout( timer );
		if ( showings.size ) {
			timer = setTimeout( again, Math.max( 1000, Math.min( ...[ ...showings.values() ].map( ( showing ) => showing.due ) ) - Date.now() ) );
		}
	}

	/** Ask again about what is shown, now or once the tab is in view. */
	function again() {
		if ( document.visibilityState !== 'visible' ) {
			document.addEventListener( 'visibilitychange', again, { once: true } );
			return;
		}
		if ( previewing ) {
			return;
		}
		for ( const element of showings.keys() ) {
			if ( element.isConnected ) {
				waiting.add( element );
			} else {
				// Off the page. If it comes back, it is a new one.
				takeDown( element );
				known.delete( element );
			}
		}
		work();
	}

	/** One request at a time, so each knows what the ones before it put up. */
	async function work() {
		if ( busy ) {
			return;
		}
		busy = true;
		while ( waiting.size ) {
			const elements = [ ...waiting ].slice( 0, MOST );
			elements.forEach( ( element ) => waiting.delete( element ) );
			const were = elements.map( signature );
			const answer = await ( previewing ? preview( elements ) : decide( elements ) );
			// One that changed while the answer came is asked about again as what it is now.
			const same = elements.filter( ( element, index ) => signature( element ) === were[ index ] );
			put( same, answer && { ...answer, placements: answer.placements.filter( ( _, index ) => same.includes( elements[ index ] ) ) } );
		}
		busy = false;
	}

	/** Decide a placement once it is on the screen or within one screen of it. */
	const near = new IntersectionObserver(
		( entries ) => {
			entries.filter( ( entry ) => entry.isIntersecting ).forEach( ( { target } ) => {
				near.unobserve( target );
				waiting.add( target );
			} );
			work();
		},
		{ rootMargin: '100% 0px' }
	);

	const signature = ( element ) => {
		const { flight, flightKeys } = element.dataset;
		return JSON.stringify( [ flight, flightKeys === undefined ? pageKeys() : read( flightKeys ) ] );
	};

	/**
	 * Find the placements marked by hand, and insert the ones placed by
	 * element. Runs again as the page changes: a placement that is new, or
	 * now about something else, is asked about.
	 */
	function look() {
		looking = 0;
		for ( const { id, selector, position } of config.placements ) {
			const marked = () => [ ...document.querySelectorAll( `[data-flight="${ id }"]` ) ];
			if ( selector && ! marked().length ) {
				try {
					const anchor = document.querySelector( selector );
					// Once for each: a page that takes it out again means it.
					if ( anchor && ! anchors.has( anchor ) ) {
						anchors.add( anchor );
						const element = document.createElement( 'div' );
						element.dataset.flight = id;
						anchor.insertAdjacentElement( position, element );
					}
				} catch {
					// A selector the browser can't read places nothing.
				}
			}
			for ( const element of marked() ) {
				const now = signature( element );
				if ( known.get( element ) === now ) {
					continue;
				}
				known.set( element, now );
				takeDown( element );
				// A copy of a filled placement holds an empty message.
				element.querySelectorAll( 'flight-message' ).forEach( ( message ) => message.remove() );
				element.hidden = false;
				near.unobserve( element );
				near.observe( element );
			}
		}
	}

	function start() {
		look();
		// Lists that change without a page load, and sites that move between pages in place.
		new MutationObserver( () => {
			looking = looking || setTimeout( look, REST );
		} ).observe( document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: [ 'data-flight', 'data-flight-keys', 'content' ] } );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', start );
	} else {
		start();
	}
} )();
