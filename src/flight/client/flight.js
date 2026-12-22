/**
 * Flight's script: finds a site's placements, asks what each shows, and draws
 * it as text. It decides nothing, and is never told what else could have run.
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

	const EVENTS = [ 'served', 'seen', 'click' ];

	const STYLE = `
		:host { display: block; font: var(--flight-font, inherit); color: var(--flight-color, inherit); }
		p { margin: 0; padding: var(--flight-padding, 0.75em 1em); border: var(--flight-border, 1px solid currentColor); background: var(--flight-background, transparent); line-height: 1.5; }
		.label { display: block; font-size: 0.8em; color: var(--flight-label-color, inherit); }
		a { color: var(--flight-link-color, inherit); }
	`;

	/** What each placement shows: {token, creative's element, events, due}. */
	const showings = new Map();
	const waiting = new Set();
	const filled = new WeakSet();
	let busy = false;
	let timer = 0;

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
					placements: elements.map( ( element ) => ( { id: element.dataset.flight, token: showings.get( element )?.token } ) ),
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

	/** Send everything that has happened to a showing so far. */
	function count( showing, event ) {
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
			element.className = className;
		}
		return element;
	}

	/** Draw a text ad: the label first, every word as text, in styles of its own. */
	function draw( element, { token, fields } ) {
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
		link.rel = 'sponsored nofollow noopener';
		const line = document.createElement( 'p' );
		line.append( make( 'span', config.label, 'label' ), make( 'strong', fields.sponsored ), ' ', make( 'span', fields.desc ), ' ', link );
		root.append( line );

		const showing = { token, message, events: new Set(), due: 0, unwatch() {} };
		// A click, the keyboard, or the middle button.
		link.addEventListener( 'click', () => count( showing, 'click' ) );
		link.addEventListener( 'auxclick', ( event ) => event.button === 1 && count( showing, 'click' ) );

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
			if ( one?.format === 'text' && /^https?:\/\//i.test( one.fields.url ) ) {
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
		for ( const element of showings.keys() ) {
			if ( element.isConnected ) {
				waiting.add( element );
			} else {
				takeDown( element );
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
			put( elements, await decide( elements ) );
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

	/** Find the placements marked by hand, and insert the ones placed by element. */
	function start() {
		for ( const { id, selector, position } of config.placements ) {
			const marked = () => [ ...document.querySelectorAll( `[data-flight="${ id }"]` ) ];
			if ( selector && ! marked().length ) {
				try {
					const element = document.createElement( 'div' );
					element.dataset.flight = id;
					document.querySelector( selector )?.insertAdjacentElement( position, element );
				} catch {
					// A selector the browser can't read places nothing.
				}
			}
			for ( const element of marked() ) {
				if ( ! filled.has( element ) ) {
					filled.add( element );
					near.observe( element );
				}
			}
		}
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', start );
	} else {
		start();
	}
} )();
