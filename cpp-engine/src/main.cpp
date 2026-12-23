#include "json.hpp"
#include <algorithm>
#include <cmath>
#include <deque>
#include <iostream>
#include <map>
#include <limits>
#include <queue>
#include <set>
#include <stdexcept>
#include <string>
#include <vector>
#include <chrono>
#include <cerrno>
#include <mutex>
#include <system_error>
#ifdef _WIN32
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#else
#include <pthread.h>
#include <semaphore.h>
#include <unistd.h>
#endif
using json=nlohmann::json;
using namespace std;
string sid(const json& v){return v.is_string()?v.get<string>():v.dump();}
int integer(const json& value, const string& name, int lo, int hi) {
    if (!value.is_number_integer()) throw runtime_error(name+" must be an integer");
    if (value.is_number_unsigned() && (hi<0 || value.get<unsigned long long>() > static_cast<unsigned long long>(hi)))
        throw runtime_error(name+" outside allowed range");
    auto number=value.get<long long>();
    if (number<lo || number>hi) throw runtime_error(name+" outside allowed range");
    return static_cast<int>(number);
}
int bounded(const json& j,const string& k,int def,int lo,int hi) {
    return j.contains(k) ? integer(j.at(k),k,lo,hi) : def;
}
vector<int> quantities(const json& values) {
    if (!values.is_array() || values.size()>10000) throw runtime_error("Expected at most 10000 resource values");
    vector<int> result;
    result.reserve(values.size());
    for (auto& value:values) result.push_back(integer(value,"Resource quantity",0,numeric_limits<int>::max()));
    return result;
}
vector<vector<int>> quantity_matrix(const json& values) {
    if (!values.is_array() || values.size()>10000) throw runtime_error("Expected at most 10000 resource rows");
    vector<vector<int>> result;
    for (auto& row:values) result.push_back(quantities(row));
    return result;
}
string upper(string s){for(char& c:s){if(c=='-'||c==' ')c='_';else c=static_cast<char>(toupper(static_cast<unsigned char>(c)));}return s;}
json schedule(const json& in){
 string policy=upper(in.value("algorithm",string("FCFS")));set<string> supported={"FCFS","SJF","PRIORITY","RR","SRTF","PREEMPTIVE_PRIORITY","MLFQ"};if(!supported.count(policy))throw runtime_error("Unknown scheduling policy");
 auto input=in.at("jobs");if(!input.is_array()||input.size()>10000)throw runtime_error("jobs must be an array with at most 10000 elements");
 struct Job{string id;int a,b,p,r,start=-1,done=-1,level=0,slice=0;};vector<Job> js;set<string> ids;
 for(auto& x:input){Job j;j.id=sid(x.at("id"));if(j.id=="CONTEXT")throw runtime_error("CONTEXT is a reserved job identifier");if(!ids.insert(j.id).second)throw runtime_error("Duplicate job ID");j.a=bounded(x,"arrival",0,0,100000);j.b=bounded(x,"burst",1,1,100000);j.p=bounded(x,"priority",5,0,100000);j.r=j.b;js.push_back(j);}
 int n=js.size(),nw=bounded(in,"workers",1,1,300),quantum=bounded(in,"quantum",2,1,10000),aging=bounded(in,"aging",10,0,100000),overhead=bounded(in,"context_switch",0,0,1000);
 struct Worker{int job=-1,cool=0,last=-1,slice=0;};vector<Worker> ws(nw);vector<bool> queued(n,false);deque<int> ready;json gantt=json::array();int done=0,t=0;long long bound=1;for(auto& j:js)bound+=j.b*(overhead+1LL)+j.a;bound=min(bound,5000000LL);
 auto append=[&](string id,int w,int time){if(!gantt.empty()){auto& x=gantt.back();if(x["job"]==id&&x["worker"]==w&&x["end"]==time){x["end"]=time+1;return;}}gantt.push_back({{"job",id},{"worker",w},{"start",time},{"end",time+1}});};
 while(done<n){if(t>bound)throw runtime_error("Scheduling input exceeds simulation limit");
  for(int k=0;k<n;k++)if(js[k].a<=t&&js[k].r>0&&!queued[k]){ready.push_back(k);queued[k]=true;}
  vector<bool> busy(n,false);for(auto& w:ws)if(w.job>=0)busy[w.job]=true;
  if(policy=="RR"||policy=="MLFQ")for(auto& w:ws)if(w.job>=0&&w.cool==0&&w.slice>=quantum*(policy=="MLFQ"?(1<<js[w.job].level):1)){
    int k=w.job;if(policy=="MLFQ")js[k].level=min(2,js[k].level+1);ready.push_back(k);busy[k]=false;w.job=-1;w.slice=0;
  }
  auto rank=[&](int k)->double{auto& j=js[k];int waited=t-j.a-(j.b-j.r);if(policy=="SJF")return j.b;if(policy=="SRTF")return j.r;if(policy=="PRIORITY"||policy=="PREEMPTIVE_PRIORITY")return j.p-(aging>0?double(waited/aging):0);if(policy=="MLFQ")return max(0,j.level-(aging>0?waited/aging:0));return j.a;};
  vector<double> ranks(n);for(int k=0;k<n;k++)ranks[k]=rank(k);
  if(policy=="MLFQ")for(auto& w:ws)if(w.job>=0&&w.cool==0&&w.slice>0){
    bool preempt=false;for(int k:ready)if(js[k].r>0&&!busy[k]&&ranks[k]<ranks[w.job]){preempt=true;break;}
    if(preempt){ready.push_back(w.job);busy[w.job]=false;w.job=-1;w.slice=0;}
  }
  if(policy=="SRTF"||policy=="PREEMPTIVE_PRIORITY"){
    vector<int> candidates;for(int k=0;k<n;k++)if(js[k].a<=t&&js[k].r>0)candidates.push_back(k);
    stable_sort(candidates.begin(),candidates.end(),[&](int a,int b){return ranks[a]==ranks[b]?js[a].a<js[b].a:ranks[a]<ranks[b];});
    set<int> chosen;for(auto& w:ws)if(w.job>=0&&(w.cool>0||w.slice==0))chosen.insert(w.job);
    for(int k:candidates)if(chosen.size()<(size_t)nw)chosen.insert(k);
    for(auto& w:ws)if(w.job>=0&&!chosen.count(w.job)){busy[w.job]=false;w.job=-1;w.slice=0;}
    for(auto& w:ws)if(w.job<0)for(int k:candidates)if(chosen.count(k)&&!busy[k]){w.job=k;w.cool=(w.last>=0&&w.last!=k)?overhead:0;w.slice=0;busy[k]=true;break;}
  }else{
    for(auto& w:ws)if(w.job<0){int best=-1;
      if(policy=="RR"){while(!ready.empty()){int k=ready.front();ready.pop_front();if(js[k].r>0&&!busy[k]){best=k;break;}}}
      else if(policy=="MLFQ"){for(int k:ready)if(js[k].r>0&&!busy[k]&&(best<0||ranks[k]<ranks[best]))best=k;if(best>=0){auto it=find(ready.begin(),ready.end(),best);if(it!=ready.end())ready.erase(it);}}
      else for(int k=0;k<n;k++)if(js[k].a<=t&&js[k].r>0&&!busy[k]&&(best<0||ranks[k]<ranks[best]||(ranks[k]==ranks[best]&&js[k].a<js[best].a)))best=k;
      if(best>=0){w.job=best;w.cool=(w.last>=0&&w.last!=best)?overhead:0;w.slice=0;busy[best]=true;}
    }
  }
  for(int wi=0;wi<nw;wi++){auto& w=ws[wi];if(w.job<0)continue;if(w.cool>0){append("CONTEXT",wi,t);w.cool--;continue;}auto& j=js[w.job];if(j.start<0)j.start=t;append(j.id,wi,t);j.r--;w.slice++;w.last=w.job;if(j.r==0){j.done=t+1;w.job=-1;w.slice=0;done++;}}
  t++;
 }
 // Sort and merge each worker's consecutive segments, independent of tick emission order.
 vector<json> segs;for(auto& g:gantt)segs.push_back(g);sort(segs.begin(),segs.end(),[](const json&a,const json&b){return a["worker"]==b["worker"]?a["start"]<b["start"]:a["worker"]<b["worker"];});gantt=json::array();for(auto& g:segs){if(!gantt.empty()&&gantt.back()["worker"]==g["worker"]&&gantt.back()["job"]==g["job"]&&gantt.back()["end"]==g["start"])gantt.back()["end"]=g["end"];else gantt.push_back(g);}
 json jobs=json::array();double sw=0,st=0,sr=0,work=0;int starving=0;for(auto& j:js){int ta=j.done-j.a,wait=ta-j.b,response=j.start-j.a;sw+=wait;st+=ta;sr+=response;work+=j.b;if(wait>max(30,5*j.b))starving++;jobs.push_back({{"id",j.id},{"arrival",j.a},{"burst",j.b},{"start",j.start},{"completion",j.done},{"waiting",wait},{"turnaround",ta},{"response",response}});}
 return {{"algorithm",policy},{"jobs",jobs},{"gantt",gantt},{"metrics",{{"average_waiting",n?sw/n:0},{"average_turnaround",n?st/n:0},{"average_response",n?sr/n:0},{"throughput",t?double(n)/t:0},{"utilization",t?100*work/(t*nw):0},{"makespan",t},{"starvation_count",starving}}},{"time_model","integer simulated time units; lower priority number is more urgent"}};
}
json banker(const json &in) {
    vector<int> av = quantities(in.at("available"));
    auto mx = quantity_matrix(in.at("maximum")), al = quantity_matrix(in.at("allocation"));
    int n = mx.size(), m = av.size();
    if (m == 0 || n != int(al.size()))
        throw runtime_error("Invalid matrix dimensions");
    for (int v : av)
        if (v < 0)
            throw runtime_error("Negative availability");
    vector<vector<int>> need = mx;
    for (int i = 0; i < n; i++) {
        if (int(mx[i].size()) != m || int(al[i].size()) != m)
            throw runtime_error("Matrix dimensions differ");
        for (int r = 0; r < m; r++) {
            if (al[i][r] < 0 || mx[i][r] < al[i][r])
                throw runtime_error("Invalid maximum/allocation");
            need[i][r] = mx[i][r] - al[i][r];
        }
    }
    auto safety = [&](const vector<int> &available, const vector<vector<int>> &a,
                      const vector<vector<int>> &nd) {
        vector<long long> work(available.begin(), available.end());
        vector<int> seq;
        vector<bool> finish(n, false);
        bool changed = true;
        while (changed) {
            changed = false;
            for (int i = 0; i < n; i++)
                if (!finish[i]) {
                    bool ok = true;
                    for (int r = 0; r < m; r++)
                        if (nd[i][r] > work[r])
                            ok = false;
                    if (ok) {
                        for (int r = 0; r < m; r++)
                            work[r] += a[i][r];
                        finish[i] = true;
                        seq.push_back(i);
                        changed = true;
                    }
                }
        }
        return seq;
    };
    bool requested = in.contains("request"), granted = false;
    string reason = "Safety evaluated from declared maximum claims";
    if (requested) {
        int p = integer(in["request"].at("process"), "Process", 0, n - 1);
        auto req = quantities(in["request"].at("resources"));
        if (p < 0 || p >= n || int(req.size()) != m)
            throw runtime_error("Invalid request dimensions");
        bool ok = true;
        for (int r = 0; r < m; r++) {
            if (req[r] < 0)
                throw runtime_error("Negative request");
            if (req[r] > need[p][r]) {
                ok = false;
                reason = "Request exceeds declared maximum claim";
            } else if (req[r] > av[r]) {
                ok = false;
                reason = "Insufficient currently available resources";
            }
        }
        if (ok) {
            auto va = av;
            auto aa = al;
            auto nn = need;
            for (int r = 0; r < m; r++) {
                va[r] -= req[r];
                aa[p][r] += req[r];
                nn[p][r] -= req[r];
            }
            if (int(safety(va, aa, nn).size()) == n) {
                av = va;
                al = aa;
                need = nn;
                granted = true;
                reason = "Request preserves a safe sequence";
            } else
                reason = "Request would leave an unsafe state; allocation unchanged";
        }
    }
    auto seq = safety(av, al, need);
    return {{"safe", int(seq.size()) == n},
            {"safe_sequence", seq},
            {"need", need},
            {"available", av},
            {"allocation", al},
            {"request_granted", requested ? json(granted) : json(nullptr)},
            {"reason", reason}};
}
json deadlock(const json &in) {
    map<string, vector<string>> graph;
    const auto &dependencies = in.at("graph");
    if (!dependencies.is_object())
        throw runtime_error("Graph must map task IDs to arrays of dependencies");
    for (auto it = dependencies.begin(); it != dependencies.end(); ++it) {
        if (!it.value().is_array())
            throw runtime_error("Task dependencies must be arrays");
        auto &neighbors = graph[it.key()];
        for (const auto &dependency : it.value())
            neighbors.push_back(sid(dependency));
    }

    map<string, int> color;
    vector<string> cycle;
    vector<pair<string, size_t>> stack;
    for (const auto &entry : graph) {
        const string &root = entry.first;
        if (color[root] != 0)
            continue;
        stack.emplace_back(root, 0);
        color[root] = 1;
        while (!stack.empty() && cycle.empty()) {
            auto &frame = stack.back();
            const auto &neighbors = graph[frame.first];
            if (frame.second == neighbors.size()) {
                color[frame.first] = 2;
                stack.pop_back();
                continue;
            }
            const auto &next = neighbors[frame.second++];
            if (color[next] == 0) {
                color[next] = 1;
                stack.emplace_back(next, 0);
            } else if (color[next] == 1) {
                const auto start = find_if(stack.begin(), stack.end(), [&](const auto &item) {
                    return item.first == next;
                });
                for (auto item = start; item != stack.end(); ++item)
                    cycle.push_back(item->first);
                cycle.push_back(next);
            }
        }
        if (!cycle.empty())
            break;
    }
    json original = cycle;
    json recovery = nullptr;
    if (!cycle.empty() && in.value("recover", false)) {
        string victim = cycle[cycle.size() - 2];
        string target = cycle.back();
        auto &edges = graph[victim];
        edges.erase(remove(edges.begin(), edges.end(), target), edges.end());
        recovery = {{"action", "release simulated dependency"}, {"task", victim}, {"released", target}};
    }
    json outgraph = json::object();
    for (auto &p : graph)
        outgraph[p.first] = p.second;
    json blocked = json::array();
    set<string> uniq(cycle.begin(), cycle.end());
    for (auto &x : uniq)
        blocked.push_back(x);
    return {{"deadlocked", !cycle.empty()},
            {"cycle", original},
            {"blocked_tasks", blocked},
            {"recovery", recovery},
            {"graph", outgraph},
            {"model", "wait-for graph with single-instance exclusive resources; cycles imply deadlock"}};
}
json allocate(const json &in) {
    auto cap = quantities(in.at("capacities")), dem = quantities(in.at("demands"));
    string algo = upper(in.value("algorithm", string("FIRST_FIT")));
    if (algo != "FIRST_FIT" && algo != "BEST_FIT" && algo != "WORST_FIT" && algo != "NEXT_FIT")
        throw runtime_error("Unknown allocation policy");
    long long total = 0, used = 0;
    for (int v : cap)
        total += v;
    json placements = json::array(), un = json::array();
    int next = 0;
    for (int d = 0; d < int(dem.size()); d++) {
        int size = dem[d];
        if (size < 1)
            throw runtime_error("Demand must be positive");
        int best = -1;
        for (int j = 0; j < int(cap.size()); j++) {
            int s = algo == "NEXT_FIT" ? (next + j) % cap.size() : j;
            if (cap[s] < size)
                continue;
            if (best < 0 || (algo == "BEST_FIT" && cap[s] < cap[best]) ||
                (algo == "WORST_FIT" && cap[s] > cap[best]))
                best = s;
            if (algo == "FIRST_FIT" || algo == "NEXT_FIT")
                break;
        }
        if (best < 0)
            un.push_back({{"demand", d},
                          {"quantity", size},
                          {"reason", "No contiguous shelter capacity fits the entire group"}});
        else {
            cap[best] -= size;
            used += size;
            next = best;
            placements.push_back({{"demand", d}, {"shelter", best}, {"quantity", size}});
        }
    }
    int largest = cap.empty() ? 0 : *max_element(cap.begin(), cap.end());
    long long available = total - used;
    return {{"algorithm", algo},
            {"placements", placements},
            {"remaining", cap},
            {"unallocated", un},
            {"total_capacity", total},
            {"used_capacity", used},
            {"wasted_space", available},
            {"largest_free_block", largest},
            {"external_fragmentation", available ? 1.0 - double(largest) / available : 0},
            {"model",
             "Non-splitting groups in reusable capacity bins; remaining capacity is not inherently waste"}};
}
json disk(const json &in) {
    auto req = quantities(in.at("requests"));
    int head = bounded(in, "head", 50, 0, 100000), maxc = bounded(in, "max_cylinder", 199, 0, 100000);
    if (head > maxc)
        throw runtime_error("Head beyond final cylinder");
    for (int v : req)
        if (v > maxc)
            throw runtime_error("Request outside disk");
    string algo = upper(in.value("algorithm", string("FCFS")));
    bool up = in.value("direction", string("up")) != "down";
    vector<int> order, path = {head};
    int h = head;
    long long move = 0;
    auto visit = [&](int v, bool serviced) {
        move += abs(v - h);
        h = v;
        path.push_back(v);
        if (serviced)
            order.push_back(v);
    };
    if (algo == "FCFS")
        for (int v : req)
            visit(v, true);
    else if (algo == "SSTF") {
        while (!req.empty()) {
            auto it = min_element(req.begin(), req.end(), [&](int a, int b) {
                return abs(a - h) == abs(b - h) ? a < b : abs(a - h) < abs(b - h);
            });
            int v = *it;
            req.erase(it);
            visit(v, true);
        }
    } else if (algo == "SCAN" || algo == "C_SCAN") {
        vector<int> lo, hi;
        for (int v : req) {
            if (v == head)
                visit(v, true);
            else
                (v < head ? lo : hi).push_back(v);
        }
        sort(lo.begin(), lo.end());
        sort(hi.begin(), hi.end());
        if (up) {
            for (int v : hi)
                visit(v, true);
            if (!lo.empty()) {
                visit(maxc, false);
                if (algo == "C_SCAN") {
                    visit(0, false);
                    for (int v : lo)
                        visit(v, true);
                } else
                    for (auto it = lo.rbegin(); it != lo.rend(); it++)
                        visit(*it, true);
            }
        } else {
            for (auto it = lo.rbegin(); it != lo.rend(); it++)
                visit(*it, true);
            if (!hi.empty()) {
                visit(0, false);
                if (algo == "C_SCAN") {
                    visit(maxc, false);
                    for (auto it = hi.rbegin(); it != hi.rend(); it++)
                        visit(*it, true);
                } else
                    for (int v : hi)
                        visit(v, true);
            }
        }
    } else {
        throw runtime_error("Unknown disk policy");
    }
    return {{"algorithm", algo},
            {"order", order},
            {"path", path},
            {"total_movement", move},
            {"model", "One-dimensional cylinders; C-SCAN wrap movement is included"}};
}
json route(const json &in) {
    struct Edge {
        string to, id;
        double d, t;
    };
    map<string, vector<Edge>> adj;
    map<string, pair<double, double>> coords;
    for (auto &n : in.value("nodes", json::array())) {
        string id = sid(n.at("id"));
        coords[id] = {n.value("x", 0.0), n.value("y", 0.0)};
        adj[id];
    }
    double scale = 1e100;
    json rejected = json::array();
    for (auto &e : in.at("edges")) {
        string a = sid(e.at("source")), b = sid(e.at("target")),
               id = e.contains("id") ? sid(e["id"]) : a + "-" + b;
        double d = e.value("distance", 1.0), t = e.value("travel_time", d);
        if (d < 0 || t < 0)
            throw runtime_error("Negative edge weights are unsupported");
        if (e.value("blocked", false)) {
            rejected.push_back({{"edge", id}, {"reason", "Road blocked"}});
            continue;
        }
        if (in.contains("vehicle") && e.contains("accessibility") && e["accessibility"].is_array() &&
            find(e["accessibility"].begin(), e["accessibility"].end(), in["vehicle"]) ==
                e["accessibility"].end()) {
            rejected.push_back({{"edge", id}, {"reason", "Vehicle not permitted"}});
            continue;
        }
        adj[b];
        adj[a].push_back({b, id, d, t});
        if (!e.value("directed", false))
            adj[b].push_back({a, id, d, t});
        if (!coords.count(a) || !coords.count(b))
            scale = 0;
        if (coords.count(a) && coords.count(b)) {
            double eu = hypot(coords[a].first - coords[b].first, coords[a].second - coords[b].second);
            if (eu > 0)
                scale = min(scale, t / eu);
        }
    }
    string start = sid(in.at("start")), goal = sid(in.at("goal")),
           algo = upper(in.value("algorithm", string("DIJKSTRA")));
    if (algo != "DIJKSTRA" && algo != "A*" && algo != "ASTAR" && algo != "A_STAR")
        throw runtime_error("Unknown routing algorithm");
    if (!adj.count(start) || !adj.count(goal))
        throw runtime_error("Unknown road node");
    bool astar = algo != "DIJKSTRA";
    if (scale == 1e100)
        scale = 0;
    auto heuristic = [&](string v) {
        if (!astar || !coords.count(v) || !coords.count(goal))
            return 0.0;
        return hypot(coords[v].first - coords[goal].first, coords[v].second - coords[goal].second) * scale;
    };
    map<string, double> dist;
    map<string, pair<string, Edge>> prev;
    for (auto &p : adj)
        dist[p.first] = 1e100;
    dist[start] = 0;
    using Q = pair<double, string>;
    priority_queue<Q, vector<Q>, greater<Q>> q;
    q.push({heuristic(start), start});
    set<string> closed;
    int visited = 0;
    while (!q.empty()) {
        auto cur = q.top();
        q.pop();
        string u = cur.second;
        if (closed.count(u))
            continue;
        closed.insert(u);
        visited++;
        if (u == goal)
            break;
        for (auto &e : adj[u])
            if (dist[u] + e.t < dist[e.to]) {
                dist[e.to] = dist[u] + e.t;
                prev[e.to] = {u, e};
                q.push({dist[e.to] + heuristic(e.to), e.to});
            }
    }
    bool reached = dist[goal] < 1e99;
    vector<string> path, edges;
    double distance = 0;
    if (reached) {
        string at = goal;
        path.push_back(at);
        while (at != start) {
            auto p = prev.at(at);
            distance += p.second.d;
            edges.push_back(p.second.id);
            at = p.first;
            path.push_back(at);
        }
        reverse(path.begin(), path.end());
        reverse(edges.begin(), edges.end());
    }
    return {{"reachable", reached},
            {"algorithm", algo},
            {"path", path},
            {"edge_ids", edges},
            {"distance", distance},
            {"travel_time", reached ? json(dist[goal]) : json(nullptr)},
            {"visited", visited},
            {"rejected_edges", rejected},
            {"reason", reached ? "Lowest reachable traversal time on the synthetic road graph"
                               : "No accessible route through unblocked roads"}};
}
#ifdef _WIN32
struct Lock {
    CRITICAL_SECTION value;
    Lock(){InitializeCriticalSection(&value);}
    ~Lock(){DeleteCriticalSection(&value);}
    void lock(){EnterCriticalSection(&value);}
    void unlock(){LeaveCriticalSection(&value);}
};
struct Semaphore {
    HANDLE value;
    explicit Semaphore(int n):value(CreateSemaphore(NULL,n,100000,NULL)) {
        if(!value) throw system_error(GetLastError(),system_category(),"CreateSemaphore");
    }
    ~Semaphore(){CloseHandle(value);}
    void wait(){if(WaitForSingleObject(value,INFINITE)!=WAIT_OBJECT_0) terminate();}
    void post(){if(!ReleaseSemaphore(value,1,NULL)) terminate();}
};
struct Condition {
    // Only the producer waits. Both wait registration and signaling hold the queue lock.
    Semaphore ready{0};
    bool waiting=false;
    void wait(Lock& lock){
        waiting=true;
        lock.unlock();
        ready.wait();
        lock.lock();
    }
    void signal(){
        if(waiting){
            waiting=false;
            ready.post();
        }
    }
};
#else
struct Lock {
    pthread_mutex_t value=PTHREAD_MUTEX_INITIALIZER;
    ~Lock(){pthread_mutex_destroy(&value);}
    void lock(){if(pthread_mutex_lock(&value)) terminate();}
    void unlock(){if(pthread_mutex_unlock(&value)) terminate();}
};
struct Semaphore {
    sem_t value;
    explicit Semaphore(int n){if(sem_init(&value,0,n)) throw system_error(errno,generic_category(),"sem_init");}
    ~Semaphore(){sem_destroy(&value);}
    void wait(){while(sem_wait(&value)!=0){if(errno!=EINTR) terminate();}}
    void post(){if(sem_post(&value)) terminate();}
};
struct Condition {
    pthread_cond_t value=PTHREAD_COND_INITIALIZER;
    ~Condition(){pthread_cond_destroy(&value);}
    void wait(Lock& lock){if(pthread_cond_wait(&value,&lock.value)) terminate();}
    void signal(){if(pthread_cond_signal(&value)) terminate();}
};
#endif

struct Activity { int worker, job, resource; bool reserved; };
struct Pool {
    Lock mutex;
    Condition not_full;
    Semaphore items, permits;
    deque<int> queue;
    vector<bool> held;
    vector<int> seen;
    vector<Activity> activity;
    int completed=0,active=0,peak=0,violations=0;
    bool closed=false;

    Pool(int resources,int jobs):items(0),permits(resources),held(resources,false),seen(jobs,0) {
        activity.reserve(2*jobs);
    }
    void produce(int job) {
        {
            lock_guard<Lock> guard(mutex);
            while(queue.size()>=64) not_full.wait(mutex);
            queue.push_back(job);
        }
        items.post();
    }
    void close(int workers) {
        {
            lock_guard<Lock> guard(mutex);
            closed=true;
        }
        for(int i=0;i<workers;i++) items.post();
    }
    void work(int worker) {
        for(;;) {
            items.wait();
            int job;
            {
                lock_guard<Lock> guard(mutex);
                if(queue.empty() && closed) return;
                job=queue.front();
                queue.pop_front();
                not_full.signal();
            }
            permits.wait();
            int resource;
            {
                lock_guard<Lock> guard(mutex);
                resource=find(held.begin(),held.end(),false)-held.begin();
                if(resource==int(held.size())) violations++;
                else held[resource]=true;
                active++;
                peak=max(peak,active);
                if(++seen[job]>1) violations++;
                activity.push_back({worker,job,resource,true});
            }
#ifdef _WIN32
            Sleep(1);
#else
            usleep(1000);
#endif
            {
                lock_guard<Lock> guard(mutex);
                if(resource<int(held.size())) held[resource]=false;
                active--;
                completed++;
                activity.push_back({worker,job,resource,false});
            }
            permits.post();
        }
    }
};

struct WorkerArg{Pool* pool;int id;};
#ifdef _WIN32
DWORD WINAPI worker_entry(LPVOID v){auto* a=static_cast<WorkerArg*>(v);a->pool->work(a->id);return 0;}
using ThreadHandle=HANDLE;
#else
void* worker_entry(void* v){auto* a=static_cast<WorkerArg*>(v);a->pool->work(a->id);return nullptr;}
using ThreadHandle=pthread_t;
#endif

struct Workers {
    Pool& pool;
    vector<WorkerArg> args;
    vector<ThreadHandle> threads;

    Workers(Pool& pool,int workers):pool(pool),args(workers) { threads.reserve(workers); }
    void start(int i) {
        args[i]={&pool,i};
#ifdef _WIN32
        auto thread=CreateThread(NULL,0,worker_entry,&args[i],0,NULL);
        if(!thread) throw system_error(GetLastError(),system_category(),"CreateThread");
#else
        ThreadHandle thread;
        int error=pthread_create(&thread,nullptr,worker_entry,&args[i]);
        if(error) throw system_error(error,generic_category(),"pthread_create");
#endif
        threads.push_back(thread);
    }
    ~Workers() {
        pool.close(static_cast<int>(threads.size()));
        for(auto thread:threads) {
#ifdef _WIN32
            if(WaitForSingleObject(thread,INFINITE)!=WAIT_OBJECT_0) terminate();
            CloseHandle(thread);
#else
            if(pthread_join(thread,nullptr)) terminate();
#endif
        }
    }
};

json concurrency(const json& in) {
    int jobs=bounded(in,"jobs",100,0,10000),workers=bounded(in,"workers",4,1,32);
    int resources=bounded(in,"resources",3,1,128),cancel=bounded(in,"cancel_after",jobs,0,jobs);
    Pool pool(resources,jobs);
    {
        Workers running(pool,workers);
        for(int i=0;i<workers;i++) running.start(i);
        for(int i=0;i<cancel;i++) pool.produce(i);
    }
    json log=json::array();
    for(const auto& event:pool.activity)
        log.push_back({{"worker",event.worker},{"job",event.job},{"resource",event.resource},
                       {"event",event.reserved?"reserved":"released"}});
 return {{"completed",pool.completed},{"cancelled",jobs-cancel},{"peak_allocations",pool.peak},{"violations",pool.violations},{"resources_released",pool.active==0},{"exactly_once",pool.completed==cancel&&pool.violations==0},{"activity",log},{"implementation",
#ifdef _WIN32
 "Win32 threads, critical section, counting semaphores with condition signaling (Ubuntu build uses pthread/sem_t/pthread_cond)"
#else
 "pthread thread pool, pthread_mutex, sem_t counting semaphores and pthread_cond producer-consumer queue"
#endif
 }};
}
int main(){try{json in;cin>>in;auto begin=chrono::steady_clock::now();string op=in.value("operation",string("schedule"));json out;if(op=="schedule")out=schedule(in);else if(op=="banker")out=banker(in);else if(op=="deadlock")out=deadlock(in);else if(op=="allocate")out=allocate(in);else if(op=="disk")out=disk(in);else if(op=="route")out=route(in);else if(op=="concurrency")out=concurrency(in);else throw runtime_error("Unknown operation");out["engine"]="C++17";out["execution_ms"]=chrono::duration<double,milli>(chrono::steady_clock::now()-begin).count();cout<<out.dump()<<endl;return 0;}catch(const exception& e){cout<<json({{"error",e.what()},{"engine","C++17"}}).dump()<<endl;return 1;}}





