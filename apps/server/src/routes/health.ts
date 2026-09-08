import { Hono } from "hono";

const health = new Hono();

health.get("/", (c) => c.json({ status: "OK", time: new Date().toDateString() }));

export default health;
