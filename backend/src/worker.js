// Cloudflare Workers entry point for the existing Express API.
import { httpServerHandler } from 'cloudflare:node';
import './server.js';
export default httpServerHandler({ port: 3000 });
