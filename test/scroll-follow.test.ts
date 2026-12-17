import assert from "node:assert/strict"
import { test } from "node:test"
import { nextFollowState } from "../src/renderer/workbench/utils/scroll-follow.ts"

test("keeps following near the bottom and pauses after scrolling away", () => {
  assert.equal(nextFollowState(true, 0), true)
  assert.equal(nextFollowState(true, 32), true)
  assert.equal(nextFollowState(true, 33), false)
})

test("only resumes following once the user returns inside the smaller threshold", () => {
  assert.equal(nextFollowState(false, 9), false)
  assert.equal(nextFollowState(false, 8), true)
})
