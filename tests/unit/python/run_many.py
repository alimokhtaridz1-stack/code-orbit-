"""Tests only: runs many small Python programs in one process and reports what each printed.

Reads a JSON list of {"code": str, "stdin": [str]} on stdin and writes a JSON list of
{"status": "ok" | "error" | "forever", "out": str, "error": str}. A program that runs more than
200000 lines is reported as "forever". Nothing here is part of the site.
"""
import builtins
import contextlib
import io
import json
import sys


class Forever(Exception):
    pass


def run(code, answers):
    out = io.StringIO()
    feed = list(answers)
    steps = [0]

    def fake_input(prompt=''):
        out.write(str(prompt))
        if not feed:
            raise EOFError('no more input')
        return feed.pop(0)

    def tracer(frame, event, arg):
        if event == 'line':
            steps[0] += 1
            if steps[0] > 200000 or out.tell() > 100000:
                raise Forever()
        return tracer

    env = {'__name__': '__main__', '__builtins__': builtins, 'input': fake_input}
    try:
        compiled = compile(code, '<question>', 'exec')
    except SyntaxError as e:
        return {'status': 'error', 'out': '', 'error': type(e).__name__}
    sys.settrace(tracer)
    try:
        with contextlib.redirect_stdout(out):
            exec(compiled, env)
        status, error = 'ok', ''
    except Forever:
        status, error = 'forever', ''
    except Exception as e:  # the question may expect an error
        status, error = 'error', type(e).__name__
    finally:
        sys.settrace(None)
    return {'status': status, 'out': out.getvalue(), 'error': error}


def main():
    jobs = json.load(sys.stdin)
    json.dump([run(j['code'], j.get('stdin', [])) for j in jobs], sys.stdout)


main()
