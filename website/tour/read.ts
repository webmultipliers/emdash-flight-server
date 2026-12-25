/** The tour's article: the ad of its booking, drawn by the script that websites load, in a page that asks nobody for anything. */

import { website } from "../../playground/website.ts";

const frame = document.querySelector<HTMLIFrameElement>("#reader");
if (frame) website(frame).show("recipes", JSON.parse(frame.dataset.words as string));
