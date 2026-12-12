import assert from "node:assert/strict"
import { test } from "node:test"
import { taskIdFromUrl } from "../src/main/akoder-url.ts"

const id = "7f4c1a5e-6b0e-4a1f-9c35-2d0c1a4b2e11"

test("reads the task id from a jump-rule URL", () => {
  assert.equal(taskIdFromUrl(`akoder://task/${id}`), id)
  assert.equal(taskIdFromUrl(`akoder://task/${id}/`), id)
  assert.equal(taskIdFromUrl(`AKODER://task/${id}`), id)
  assert.equal(taskIdFromUrl(`akoder:///task/${id}`), id)
})

test("ignores anything else, so a stray URL cannot select an arbitrary session", () => {
  for (const value of [
    `https://task/${id}`,
    "akoder://task/not-a-uuid",
    `akoder://session/${id}`,
    `akoder://task/${id}/extra`,
    "akoder://",
    "akoder://task/",
    "",
    "nonsense",
  ]) {
    assert.equal(taskIdFromUrl(value), null, value)
  }
})
