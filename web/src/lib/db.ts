import { Resolver } from "node:dns";
import { Socket, type LookupFunction } from "node:net";
import { Pool } from "pg";

// Same Neon database as the old Express app. Certificate and hostname are
// verified explicitly (sslmode=verify-full).
function secureDatabaseUrl(): string {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required.");
  const url = new URL(value);
  url.searchParams.set("sslmode", "verify-full");
  return url.toString();
}

// Development only: some networks' DNS servers refuse to resolve Neon
// hostnames. Set DB_DNS_SERVERS (for example "1.1.1.1,8.8.8.8") to look the
// database host up through those servers instead. Only the address lookup
// changes; TLS still verifies the certificate against the real hostname.
function dnsOverrideSocket(): (() => Socket) | undefined {
  const servers = process.env.DB_DNS_SERVERS?.split(",").map((s) => s.trim()).filter(Boolean);
  if (!servers?.length || process.env.NODE_ENV === "production") return undefined;
  const resolver = new Resolver({ timeout: 5000, tries: 2 });
  resolver.setServers(servers);
  const lookup: LookupFunction = (hostname, options, callback) => {
    resolver.resolve4(hostname, (error, addresses) => {
      if (error || !addresses.length) {
        callback(error ?? new Error("No address for " + hostname), "", 4);
      } else if (options.all) {
        callback(null, addresses.map((address) => ({ address, family: 4 })));
      } else {
        callback(null, addresses[0], 4);
      }
    });
  };
  return () => {
    const socket = new Socket();
    const connect = socket.connect.bind(socket) as (options: object) => Socket;
    (socket as unknown as { connect: (port: number, host: string) => Socket }).connect = (port, host) =>
      connect({ port, host, lookup });
    return socket;
  };
}

// Reuse one pool across hot reloads in development and across invocations
// of a warm serverless function.
const globalForPool = globalThis as unknown as { sellexPool?: Pool };

function createPool(): Pool {
  const pool = new Pool({
    connectionString: secureDatabaseUrl(),
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    stream: dnsOverrideSocket(),
  });
  pool.on("error", (error) => {
    console.error("Unexpected database error:", error.message);
  });
  return pool;
}

export function db(): Pool {
  globalForPool.sellexPool ??= createPool();
  return globalForPool.sellexPool;
}
