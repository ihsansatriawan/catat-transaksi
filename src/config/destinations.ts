import type { Destination } from "../core/types.js";

/** The closed list of places money can be sent to. */
export const destinations: Destination[] = [
  { id: "bri", name: "BRI", kind: "bank", aliases: ["bri"] },
  { id: "bca", name: "BCA", kind: "bank", aliases: ["bca"] },
  { id: "mandiri", name: "Mandiri", kind: "bank", aliases: ["mandiri"] },
  { id: "bni", name: "BNI", kind: "bank", aliases: ["bni"] },
  { id: "bsi", name: "BSI", kind: "bank", aliases: ["bsi"] },
  { id: "btn", name: "BTN", kind: "bank", aliases: ["btn"] },
  { id: "cimb", name: "CIMB", kind: "bank", aliases: ["cimb"] },
  { id: "permata", name: "Permata", kind: "bank", aliases: ["permata"] },
  { id: "danamon", name: "Danamon", kind: "bank", aliases: ["danamon"] },
  { id: "jago", name: "Jago", kind: "bank", aliases: ["jago"] },
  { id: "seabank", name: "SeaBank", kind: "bank", aliases: ["seabank"] },
  { id: "blu", name: "blu", kind: "bank", aliases: ["blu"] },
  { id: "dana", name: "DANA", kind: "ewallet", aliases: ["dana"] },
  { id: "ovo", name: "OVO", kind: "ewallet", aliases: ["ovo"] },
  { id: "gopay", name: "GoPay", kind: "ewallet", aliases: ["gopay"] },
  { id: "shopeepay", name: "ShopeePay", kind: "ewallet", aliases: ["shopeepay"] },
  { id: "linkaja", name: "LinkAja", kind: "ewallet", aliases: ["linkaja"] },
];
