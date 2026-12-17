from app import terminal
from app.controller import Sensors


def test_decisions_and_faults_stay_visible_during_fast_forward(monkeypatch, capsys):
    monkeypatch.setenv("NO_COLOR", "1")
    monkeypatch.setattr(terminal.time, "monotonic", lambda: 10)
    feed = terminal.DecisionFeed()
    s = Sensors(minute=600, solar=1732, energy=2400000, reserve=20, grid=True,
                sensor=True, battery=True, limit=3500, loads=[150,150,60,100,0,0,0],
                priorities=[0,1,0,2,2,2])
    for minute in [600, 600, 601, 602, 660]:
        s.minute = minute
        feed.show(s, 'Solar', 15, 460, 0, 0, 1000, 1.25)
    output = capsys.readouterr().out
    assert output.count('10:00') == 1 and '10:01' not in output and '11:00' in output
    assert '60.0%' in output and 'Charge 1000 W' in output and '1.25 ms' in output
    assert '\033' not in output

    s.loads[5] = 1500
    feed.show(s, 'Hybrid', 47, 1960, 0, 228, 0, 1)
    s.solar = 520
    feed.show(s, 'WAPDA', 47, 1960, 1960, 0, 0, 1)
    s.grid = False
    feed.show(s, 'Solar', 15, 460, 0, 0, 60, 1)
    s.solar = 0
    feed.show(s, 'Battery', 15, 460, 0, 460, 0, 1)
    s.grid = True
    feed.show(s, 'WAPDA', 47, 1960, 1960, 0, 0, 1)
    output = capsys.readouterr().out
    assert 'Solar to Hybrid' in output and 'Hybrid to WAPDA' in output
    assert 'battery supplies 228 W' in output
    assert output.count('WAPDA outage') == output.count('Suspended AC') == 1
    assert 'Reconnected AC' in output and 'WAPDA restored' in output
