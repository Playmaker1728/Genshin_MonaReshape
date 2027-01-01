// JSON Lines worker. One immutable Mona context per preset, a fresh attribute
// graph for every build. No data is written by the worker.
use std::io::{self, BufRead};
use std::time::Instant;
use mona::{artifacts::{Artifact, effect_config::ArtifactEffectConfig},
    attribute::SimpleAttributeGraph2 as Graph, buffs::Buff, character::Character,
    target_functions::TargetFunction, weapon::Weapon};
use mona_wasm::{applications::{common::ArtifactFilterConfig, optimize_artifacts::{
    algorithm::SingleOptimizeAlgorithm, inter::{OptimizeArtifactInterface as Input, OptimizationResult},
    single_optimize::optimize_single_interface_wasm}}, target_function::dsl_tf::TargetFunctionDSL};
use serde_json::{json,Value};

#[allow(unused_imports,dead_code,unused_variables,unused_mut)]
mod prepared { include!(concat!(env!("OUT_DIR"),"/prepared.rs")); }
struct Session {
    input: Input, character: Character<Graph>, weapon: Weapon<Graph>,
    buffs: Vec<Box<dyn Buff<Graph>>>, target: Box<dyn TargetFunction>,
    effects: Option<ArtifactEffectConfig>, filter: ArtifactFilterConfig,
    search: Box<dyn SingleOptimizeAlgorithm>,
}
impl Session {
    fn prepare(input: Input) -> Self {
        let character = input.character.to_character();
        let weapon = input.weapon.to_weapon(&character);
        let target: Box<dyn TargetFunction> = if input.target_function.use_dsl {
            Box::new(TargetFunctionDSL::new(input.target_function.dsl_source.as_ref().unwrap()))
        } else {input.target_function.to_target_function(&character, &weapon)};
        let buffs: Vec<Box<dyn Buff<Graph>>> = input.buffs.iter().map(|b| b.to_buff()).collect();
        let effects = input.artifact_config.clone().map(|x| x.to_config());
        let filter = ArtifactFilterConfig::from_optional_with_auto_filter(
            input.filter.clone(), &character, &weapon, &target, effects.as_ref(), &buffs);
        let search: Box<dyn SingleOptimizeAlgorithm> = match input.algorithm {
            mona_wasm::applications::optimize_artifacts::algorithm::SingleOptimizeAlgorithmName::AStarV2
                if !input.target_function.use_dsl => Box::new(prepared::CutoffAlgo3 {
                    weights: Default::default(),accuracy_factor:1.,worker_id:0,worker_count:1
                }),
            _ => input.algorithm.get_algorithm()
        };
        Self {input,character,weapon,buffs,target,effects,filter,search}
    }

    fn evaluate(&self, items: &[&Artifact], reference: bool) -> Option<OptimizationResult> {
        if reference {
            return optimize_single_interface_wasm(&self.input,items,&self.input.algorithm.get_algorithm(),100).into_iter().next();
        }
        let legal = self.filter.filter_artifact(items);
        // With one item per slot A* V2 has a single leaf. Evaluate that leaf
        // directly, using the same constraints and scoring implementation.
        if items.len()==5 && matches!(self.input.algorithm,
            mona_wasm::applications::optimize_artifacts::algorithm::SingleOptimizeAlgorithmName::AStarV2) {
            use mona_wasm::applications::optimize_artifacts::algorithms::common::ValueFunction;
            let default=Default::default();
            let constraint=self.input.constraint.as_ref().unwrap_or(&default);
            if legal.len()!=5 || !constraint.check_set_satisfied(&legal) {return None}
            let mut ordered=legal;
            ordered.sort_by_key(|x|x.slot as usize);
            if ordered.windows(2).any(|p| p[0].slot==p[1].slot) {return None}
            let effects=self.effects.as_ref().cloned().unwrap_or_else(||
                self.target.get_default_artifact_config(&Default::default()));
            let g=ValueFunction {artifact_effect_config:&effects,character:&self.character,
                weapon:&self.weapon,target_function:&self.target,buffs:&self.buffs,
                enemy:&Default::default(),constraint};
            let attr=g.get_attribute(&ordered);
            if !g.check_attribute_attribute(&attr) {return None}
            let value=g.score_attribute(&attr,&ordered);
            return Some(OptimizationResult {flower:Some(ordered[0].id),feather:Some(ordered[1].id),
                sand:Some(ordered[2].id),goblet:Some(ordered[3].id),head:Some(ordered[4].id),value,ratio:1.})
        }
        self.search.optimize(&legal,self.effects.clone(),&self.character,&self.weapon,
            &self.target,&Default::default(),&self.buffs,
            self.input.constraint.as_ref().unwrap_or(&Default::default()),100).into_iter().next()
    }
}

fn handle(mut msg: Value, session: &mut Option<Session>) -> Result<Value,String> {
    let start = Instant::now();
    if let Some(cfg) = msg.get_mut("cfg") {
        *session = None;
        let input = serde_json::from_value(cfg.take()).map_err(|e| e.to_string())?;
        *session = Some(Session::prepare(input));
    }
    let sess = session.as_ref().ok_or("missing session")?;
    let mut items: Vec<Artifact> = serde_json::from_value(msg["items"].take()).map_err(|e|e.to_string())?;
    let vectors: Vec<Vec<f64>> = serde_json::from_value(msg["vectors"].take()).map_err(|e|e.to_string())?;
    let reference = msg["reference"] == true;
    let prepare = start.elapsed().as_secs_f64()*1000.;
    let start = Instant::now();
    let mut rows = Vec::with_capacity(vectors.len());
    for vector in vectors {
        let change = &mut items.last_mut().ok_or("empty pool")?.sub_stats;
        if change.len()!=vector.len() {return Err("wrong vector length".into())}
        for (stat,x) in change.iter_mut().zip(vector) {stat.1=x;}
        rows.push(sess.evaluate(&items.iter().collect::<Vec<_>>(),reference));
    }
    let ms = start.elapsed().as_secs_f64()*1000.;
    Ok(json!({"rows":rows,"ms":ms,"prepare":prepare}))
}

fn main() {
    let mut session = None;
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(||
            serde_json::from_str(&line).map_err(|e|e.to_string()).and_then(|v|handle(v,&mut session))
        )).unwrap_or_else(|_|Err("Mona panic".into()));
        match result {
            Ok(out) => println!("RESHAPE:{}",out),
            Err(error) => {session=None;println!("RESHAPE:{}",json!({"error":error}));}
        }
    }
}
