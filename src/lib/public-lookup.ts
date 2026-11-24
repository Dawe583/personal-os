import { lookup, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { privateHost } from "@/lib/sites";

/** Error code `publicLookup` fails with when a host resolves to a private address. */
export const PRIVATE = "EPRIVATE";

/** Resolves for the connection itself and refuses private addresses, so a DNS answer can't change between the check and the request. */
export const publicLookup = ((hostname: string, options: { all?: boolean }, callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    if (!addresses.length || addresses.some((a) => privateHost(a.address))) return callback(Object.assign(new Error("private address"), { code: PRIVATE }), "");
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}) as unknown as LookupFunction;
