/* ui/explainers/registry.js - registry of explainer page builders.
 *
 * Each page file registers a `build(host, env)` function under its explainer id
 * (the id used in content.explainers). The explainer view looks builders up here
 * when a page without a lab is opened.
 *
 * Default export: `{ register, get }`.
 */

const builders = {};

function register(id, build) {
  builders[id] = build;
}

function get(id) {
  return builders[id] || null;
}

const api = { register, get };

export default api;
