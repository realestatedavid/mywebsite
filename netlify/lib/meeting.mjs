import { items } from "../../public/comp/analysis.js";
export function updateMeeting(body, prior) {
  const { recap, price, choices } = body;
  if (
    typeof recap !== "string" ||
    recap.length > 3500 ||
    typeof price !== "string" ||
    !/^\d{0,9}$/.test(price) ||
    (price && Number(price) <= 0) ||
    !choices ||
    typeof choices !== "object" ||
    Array.isArray(choices)
  )
    return null;
  for (const [k, v] of Object.entries(choices))
    if (!Object.hasOwn(items, k) || !items[k].slice(1).includes(v)) return null;
  const draft = { recap: recap.trim(), price, choices };
  let published = prior?.published || null;
  if (body.intent === "approve") {
    if (
      !draft.recap ||
      body.approveRecap !== true ||
      typeof body.approvePrice !== "boolean" ||
      (body.approvePrice && !price)
    )
      return null;
    published = {
      recap: draft.recap,
      price: body.approvePrice ? price : "",
      date: Date.now(),
    };
  } else if (body.intent === "withdraw") published = null;
  else if (body.intent !== "draft") return null;
  return { draft, published };
}
