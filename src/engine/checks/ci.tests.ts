import type { Check, Result } from "../check.js";
import { cards, unreadableReasons, voices } from "../copy.js";
import { manifestOf, readManifest } from "../manifest.js";
import { otherCiFile, readWorkflows } from "../workflows.js";
import { workflowReasons } from "../copy.js";

/** The commands that run a project's tests, whatever the script inside them is. */
const TEST_COMMAND =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test\b|npm\s+t\b|pytest\b|python3?\s+-m\s+(?:pytest|unittest)\b|tox\b|go\s+test\b|cargo\s+test\b)/;

/** npm's placeholder for a project with no tests. */
const NO_TESTS = /no test specified/;

export const ciTests: Check = {
  id: "ci.tests",
  title: "Tests in CI",
  booksName: "automated testing",
  needs: [],
  voice: voices["ci.tests"],
  card: cards["ci.tests"],
  run(repo): Result {
    const read = readManifest(repo);
    const scripts = manifestOf(read)?.scripts;
    const test =
      typeof scripts === "object" && scripts !== null ? (scripts as Record<string, unknown>).test : undefined;
    const script =
      typeof test === "string" && test.trim() !== "" && !NO_TESTS.test(test) ? test.trim() : undefined;

    const workflows = readWorkflows(repo);
    const runsTests = workflows.some(({ runs }) =>
      runs.some(({ text }) => TEST_COMMAND.test(text) || (script !== undefined && text.includes(script))),
    );
    if (runsTests) return { verdict: "clean" };
    // No step runs a known test command, and the test script that one might run is in a package.json nobody read.
    if (read.state === "unreadable")
      return { verdict: "not-investigated", reason: unreadableReasons.manifest(read.path) };
    // Nor in a workflow nobody could read: it may hold the test step.
    const unreadable = workflows.find(({ readable }) => !readable);
    if (unreadable !== undefined)
      return { verdict: "not-investigated", reason: workflowReasons.unreadable(unreadable.path) };
    // Nor in another CI system's file, whose steps are not read yet: it may hold the test step.
    const other = otherCiFile(repo);
    if (other !== undefined) return { verdict: "not-investigated", reason: workflowReasons.otherCi(other) };
    return { verdict: "found", evidence: workflows.map(({ path }) => ({ path, rule: "no-test-step" })) };
  },
};
