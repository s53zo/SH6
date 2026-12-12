use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

#[derive(Default)]
struct State {
    active: bool,
    next_ticket: u64,
    waiting: VecDeque<u64>,
}

#[derive(Default)]
pub struct ScanQueue {
    state: Mutex<State>,
    changed: Condvar,
}

pub struct ScanPermit<'a>(&'a ScanQueue);

impl ScanQueue {
    #[cfg(test)]
    pub fn acquire(&self, capacity: usize, timeout: Duration) -> Option<ScanPermit<'_>> {
        self.acquire_while(capacity, timeout, || true)
    }

    pub fn acquire_while(&self, capacity: usize, timeout: Duration, keep_waiting: impl Fn() -> bool) -> Option<ScanPermit<'_>> {
        if !keep_waiting() { return None; }
        let deadline = Instant::now() + timeout;
        let mut state = self.state.lock().unwrap();
        if !state.active && state.waiting.is_empty() {
            state.active = true;
            return Some(ScanPermit(self));
        }
        if state.waiting.len() >= capacity {
            return None;
        }
        let ticket = state.next_ticket;
        state.next_ticket += 1;
        state.waiting.push_back(ticket);
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() || !keep_waiting() {
                state.waiting.retain(|&other| other != ticket);
                self.changed.notify_all();
                return None;
            }
            if !state.active && state.waiting.front() == Some(&ticket) {
                state.waiting.pop_front();
                state.active = true;
                return Some(ScanPermit(self));
            }
            state = self.changed.wait_timeout(state, remaining.min(Duration::from_millis(100))).unwrap().0;
        }
    }

    #[cfg(test)]
    pub fn waiting(&self) -> usize {
        self.state.lock().unwrap().waiting.len()
    }
}

impl Drop for ScanPermit<'_> {
    fn drop(&mut self) {
        self.0.state.lock().unwrap().active = false;
        self.0.changed.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, thread};

    #[test]
    fn admission_is_fifo_and_bounded() {
        let queue = ScanQueue::default();
        let limit = Duration::from_secs(5);
        let active = queue.acquire(2, limit).unwrap();
        thread::scope(|scope| {
            let (send, receive) = mpsc::channel();
            for index in 0..2 {
                let queue = &queue;
                let send = send.clone();
                scope.spawn(move || {
                    let _permit = queue.acquire(2, limit).unwrap();
                    send.send(index).unwrap();
                });
                let deadline = Instant::now() + limit;
                while queue.waiting() != index + 1 {
                    assert!(Instant::now() < deadline);
                    thread::yield_now();
                }
            }
            assert!(queue.acquire(2, limit).is_none());
            drop(active);
            assert_eq!(receive.recv_timeout(limit).unwrap(), 0);
            assert_eq!(receive.recv_timeout(limit).unwrap(), 1);
        });
    }

    #[test]
    fn cancelled_waiter_releases_capacity_before_active_scan_finishes() {
        let queue = ScanQueue::default();
        let _active = queue.acquire(1, Duration::ZERO).unwrap();
        let start = Instant::now();
        assert!(queue.acquire_while(1, Duration::from_secs(5), || {
            start.elapsed() < Duration::from_millis(50)
        }).is_none());
        assert_eq!(queue.waiting(), 0);
        assert!(start.elapsed() < Duration::from_secs(2));
    }

    #[test]
    fn timed_out_waiter_releases_its_place() {
        let queue = ScanQueue::default();
        let active = queue.acquire(1, Duration::ZERO).unwrap();
        assert!(queue.acquire(1, Duration::from_millis(10)).is_none());
        assert_eq!(queue.waiting(), 0);
        drop(active);
        assert!(queue.acquire(1, Duration::ZERO).is_some());
    }
}
