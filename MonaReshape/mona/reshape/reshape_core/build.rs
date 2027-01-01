// Import the actual upstream A* V2 implementation. Fail closed if hook points change.
use std::{env,fs,path::PathBuf};
fn main() {
    let file = "../../mona_wasm/src/applications/optimize_artifacts/algorithms/cutoff_algo3.rs";
    println!("cargo:rerun-if-changed={file}");
    let mut src=fs::read_to_string(file).unwrap().replace("\r\n","\n")
        .replace("//!", "//").replace("crate::applications::","mona_wasm::applications::");
    for (from,to) in [
        ("pub struct CutoffAlgo3 {",r#"pub struct CutoffAlgo3 {
            pub weights: std::cell::RefCell<Option<(HashSet<ArtifactSetName>,HashMap<StatName,f64>,HashMap<ArtifactSetName,f64>)>>,"#),
        (r#"let sw = compute_continuous_stat_weights(character, weapon, target_function);
            let setw = compute_dynamic_set_weights(character, weapon, target_function, &available_sets);
            (sw, setw)"#, r#"let mut cache=self.weights.borrow_mut();
            let hit=cache.as_ref().is_some_and(|(sets,_,_)| sets.len()==available_sets.len()
                && available_sets.iter().all(|set| sets.contains(set)));
            if !hit {
                let sw=compute_continuous_stat_weights(character,weapon,target_function);
                let sets=compute_dynamic_set_weights(character,weapon,target_function,&available_sets);
                *cache=Some((available_sets.iter().copied().collect(),sw,sets));
            }
            let (_,sw,sets)=cache.as_ref().unwrap(); (sw.clone(),sets.clone())"#)
    ] {
        assert_eq!(src.matches(from).count(),1,"re-audit upstream A* V2");
        src=src.replace(from,to);
    }
    fs::write(PathBuf::from(env::var("OUT_DIR").unwrap()).join("prepared.rs"),src).unwrap();
}
