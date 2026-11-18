import {parseEther} from "viem";
import {INITIAL_STATE, nextAlert} from "./gas-alert";

const ADDR = "0x597756434f628C5Cfcdf5797424c4d6a74b0c3DA";
const LOW = parseEther("0.0003");
const H = 3_600_000;

describe("nextAlert", () => {
  it("잔고가 넉넉하면 아무 말도 안 한다", () => {
    const r = nextAlert(INITIAL_STATE, parseEther("0.001"), LOW, 0, ADDR);
    expect(r.post).toBeNull();
    expect(r.state).toEqual(INITIAL_STATE);
  });

  it("떨어지면 #봇-로그에 한 번, 같은 날 다시 보면 조용하다", () => {
    const first = nextAlert(INITIAL_STATE, parseEther("0.0001"), LOW, 0, ADDR);
    expect(first.post?.channel).toBe("log");
    expect(first.post?.text).toContain("가스 부족");
    const again = nextAlert(first.state, parseEther("0.00009"), LOW, 10 * 60_000, ADDR);
    expect(again.post).toBeNull();
  });

  it("하루 넘게 안 풀리면 #업무에 하루 한 번만", () => {
    let s = nextAlert(INITIAL_STATE, 0n, LOW, 0, ADDR).state;
    const day = nextAlert(s, 0n, LOW, 24 * H, ADDR);
    expect(day.post?.channel).toBe("work");
    s = day.state;
    expect(nextAlert(s, 0n, LOW, 30 * H, ADDR).post).toBeNull();
    expect(nextAlert(s, 0n, LOW, 48 * H, ADDR).post?.channel).toBe("work");
  });

  it("풀리면 #봇-로그에 복구를 알리고 처음 상태로 돌아간다", () => {
    const low = nextAlert(INITIAL_STATE, 0n, LOW, 0, ADDR).state;
    const ok = nextAlert(low, parseEther("0.001"), LOW, H, ADDR);
    expect(ok.post?.channel).toBe("log");
    expect(ok.post?.text).toContain("복구");
    expect(ok.state).toEqual(INITIAL_STATE);
  });
});
