// @vitest-environment happy-dom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import SubmitForm from "../app/submit/submit-form"
import { compressDemo } from "../lib/demo-compression-runner"
import {
  DEMO_FIELD,
  parseSubmissionForm,
  validateSubmission,
} from "../lib/submission-form"
import { SUBMIT_ACTION, TURNSTILE_FIELD } from "../lib/turnstile-shared"

vi.mock("../lib/demo-compression-runner", () => ({ compressDemo: vi.fn() }))

describe("the submission form and browser check", () => {
  let root: Root
  let host: HTMLDivElement
  let challenge: Parameters<NonNullable<Window["turnstile"]>["render"]>[1]
  const reset = vi.fn()
  const remove = vi.fn()
  const compressed = new Blob(["compressed"], { type: "video/mp4" })
  const post = vi.fn<typeof fetch>()
  const input = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`)!
  const button = () =>
    host.querySelector<HTMLButtonElement>('button[type="submit"]')!

  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "fixture-site-key")
    vi.stubGlobal("fetch", post.mockReset())
    window.turnstile = {
      render: vi.fn((_el, options) => {
        challenge = options
        return "widget-1"
      }),
      reset: reset.mockReset(),
      remove: remove.mockReset(),
    }
    vi.mocked(compressDemo)
      .mockReset()
      .mockResolvedValue({ ok: true, blob: compressed, bytes: compressed.size })
    host = document.body.appendChild(document.createElement("div"))
    root = createRoot(host)
    await act(async () => root.render(<SubmitForm contributors={[]} />))
  })
  afterEach(async () => {
    await act(async () => root.unmount())
    host.remove()
    delete window.turnstile
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  async function chooseFile() {
    Object.defineProperty(input("demo"), "files", {
      configurable: true,
      value: [new File(["private source video"], "private-name.mov")],
    })
    await act(async () => {
      input("demo").dispatchEvent(new Event("change", { bubbles: true }))
    })
  }

  async function prepareForm() {
    for (const [id, value] of Object.entries({
      contributor: "Tester",
      email: "test@example.com",
      caption: "Test demo",
      source: "https://example.com",
    })) {
      const el = input(id)
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(el, value)
      await act(async () => {
        el.dispatchEvent(new Event("input", { bubbles: true }))
      })
    }
    const category = host.querySelector<HTMLSelectElement>("select")!
    category.value = "Buttons"
    await act(async () => {
      category.dispatchEvent(new Event("change", { bubbles: true }))
      input("consent").click()
    })
    await chooseFile()
  }
  async function submit() {
    await act(async () => {
      host
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    })
  }

  it("shows the selected filename once and restores the file chooser after removal", async () => {
    const name = host.querySelector<HTMLElement>("#demo-filename")!
    const action = host.querySelector<HTMLInputElement>("#demo")!.closest("label")!
    expect(action.textContent).toBe("Choose file")
    expect(name.textContent).toBe("No file selected")
    await chooseFile()
    expect(action.textContent).toBe("Change file")
    expect(name.title).toBe("private-name.mov")
    expect(host.textContent!.split("private-name.mov")).toHaveLength(2)
    const removeFile = Array.from(host.querySelectorAll("button")).find(
      (el) => el.textContent === "REMOVE"
    )!
    await act(async () => removeFile.click())
    expect(action.textContent).toBe("Choose file")
    expect(name.textContent).toBe("No file selected")
    expect(document.activeElement).toBe(input("demo"))
    expect(button().disabled).toBe(true)
    expect(post).not.toHaveBeenCalled()
  })

  it("waits for compression before it starts the browser check", async () => {
    let finish!: (result: Awaited<ReturnType<typeof compressDemo>>) => void
    vi.mocked(compressDemo).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      })
    )
    await chooseFile()
    expect(window.turnstile!.render).not.toHaveBeenCalled()
    expect(button().disabled).toBe(true)
    await act(async () =>
      finish({ ok: true, blob: compressed, bytes: compressed.size })
    )
    expect(window.turnstile!.render).toHaveBeenCalledTimes(1)
    expect(button().disabled).toBe(true)
  })

  it("does not post a completed form before a token arrives", async () => {
    expect(window.turnstile!.render).not.toHaveBeenCalled()
    await prepareForm()
    expect(button().disabled).toBe(true)
    await submit()
    expect(post).not.toHaveBeenCalled()
  })

  it("sends all required fields only to our endpoint and retries with a fresh token", async () => {
    await prepareForm()
    expect(challenge.action).toBe(SUBMIT_ACTION)
    expect(challenge["response-field"]).toBe(false)
    post.mockResolvedValueOnce(Response.json({ ok: false }, { status: 403 }))
    await act(async () => challenge.callback("fixture-first"))
    await submit()
    expect(reset).toHaveBeenCalledWith("widget-1")
    expect(button().disabled).toBe(true)
    await act(async () => challenge.callback("fixture-second"))
    post.mockResolvedValueOnce(Response.json({ ok: true, notified: true }))
    await submit()
    expect(post).toHaveBeenCalledTimes(2)
    const [url, options] = post.mock.calls[1]
    expect(url).toBe("/api/submit")
    const body = options!.body as FormData
    expect(body.get(TURNSTILE_FIELD)).toBe("fixture-second")
    expect(body.get("email")).toBe("test@example.com")
    expect(compressDemo).toHaveBeenCalledTimes(1)
    const demo = body.get(DEMO_FIELD) as File
    expect(demo.name).not.toBe("private-name.mov")
    expect(await demo.text()).toBe("compressed")
    expect(validateSubmission(parseSubmissionForm(body, demo.size))).toEqual({})
    expect(button().disabled).toBe(true)
  })

  it("shows a visible refusal when the public key is absent", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "")
    await chooseFile()
    expect(host.textContent).toMatch(/browser check is unavailable/i)
    expect(window.turnstile!.render).not.toHaveBeenCalled()
    expect(button().disabled).toBe(true)
  })

  it("retries a failed script without replacing the file or reloading the form", async () => {
    const api = window.turnstile!
    delete window.turnstile
    const scripts = vi
      .spyOn(document.head, "appendChild")
      .mockImplementation((node) => node)
    try {
      await chooseFile()
      const first = scripts.mock.calls[0]?.[0] as HTMLScriptElement | undefined
      expect(first?.src).toBe(
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
      )
      await act(async () => {
        first!.dispatchEvent(new Event("error"))
      })
      expect(host.textContent).toMatch(/browser check did not load/i)
      const retry = Array.from(host.querySelectorAll("button")).find((el) =>
        /retry browser check/i.test(el.textContent ?? "")
      )!
      await act(async () => retry.click())
      const replacement = scripts.mock.calls[1][0] as HTMLScriptElement
      expect(replacement).not.toBe(first)
      window.turnstile = api
      await act(async () => {
        replacement.dispatchEvent(new Event("load"))
      })
      await act(async () => challenge.callback("fixture-renewed"))
      expect(button().disabled).toBe(false)
      expect(vi.mocked(compressDemo)).toHaveBeenCalledTimes(1)
      expect(post).not.toHaveBeenCalled()
    } finally {
      scripts.mockRestore()
    }
  })

  it("ignores a token from a removed widget after a new file is ready", async () => {
    await chooseFile()
    const previous = challenge
    const clear = Array.from(host.querySelectorAll("button")).find(
      (el) => el.textContent === "REMOVE"
    )!
    await act(async () => clear.click())
    expect(remove).toHaveBeenCalledWith("widget-1")
    await chooseFile()
    await act(async () => previous.callback("discarded fixture"))
    expect(button().disabled).toBe(true)
    await act(async () => challenge.callback("current fixture"))
    expect(button().disabled).toBe(false)
  })

  it("recovers from a synchronous render failure without posting", async () => {
    vi.mocked(window.turnstile!.render).mockImplementationOnce(() => {
      throw new Error("fixture error")
    })
    await chooseFile()
    expect(host.textContent).toMatch(/browser check did not complete/i)
    expect(button().disabled).toBe(true)
    const retry = Array.from(host.querySelectorAll("button")).find((el) =>
      /retry browser check/i.test(el.textContent ?? "")
    )!
    await act(async () => retry.click())
    await act(async () => challenge.callback("renewed fixture"))
    expect(button().disabled).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  it("discards tokens on widget failure or expiry and offers a new check", async () => {
    await chooseFile()
    await act(async () => challenge.callback("fixture-expired"))
    await act(async () => challenge["expired-callback"]?.())
    expect(button().disabled).toBe(true)
    await act(async () => challenge.callback("fixture-renewed"))
    expect(button().disabled).toBe(false)
    await act(async () => {
      challenge["error-callback"]?.()
    })
    expect(button().disabled).toBe(true)
    const retry = Array.from(host.querySelectorAll("button")).find((el) =>
      /retry browser check/i.test(el.textContent ?? "")
    )
    expect(retry).toBeDefined()
    await act(async () => retry!.click())
    expect(reset).toHaveBeenCalledWith("widget-1")
    expect(post).not.toHaveBeenCalled()
  })
})
